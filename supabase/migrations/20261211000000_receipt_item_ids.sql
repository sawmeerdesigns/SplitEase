-- Batch B review fixes.
-- 1. save_expense_receipt(): a client item id already used by another receipt (a recurring occurrence copied
--    its template's items) no longer fails the whole save with a unique violation; the item gets a fresh id.
-- 2. expense_receipts.receipt_date is dropped: it was never filled, and the expense's own date already is the
--    receipt's date when the expense comes from a scan.

alter table public.expense_receipts drop column receipt_date;

create or replace function public.save_expense_receipt(p_expense uuid, r jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  ex expenses;
  it jsonb;
  a jsonb;
  item uuid;
  pos int := 0;
  pu uuid;
  pg uuid;
  items_sum bigint := 0;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into ex from expenses where id = p_expense;
  if not found or not can_access_expense(p_expense) then raise exception 'no access to this expense'; end if;
  if ex.split_mode <> 'items' then raise exception 'this expense is not split by item'; end if;
  if (r->>'total')::bigint is distinct from ex.original_amount then raise exception 'the receipt total must equal the expense amount'; end if;
  if jsonb_typeof(r->'items') <> 'array' or jsonb_array_length(r->'items') not between 1 and 200 then raise exception 'a receipt needs 1 to 200 items'; end if;

  delete from expense_receipts where expense_id = p_expense;
  insert into expense_receipts (expense_id, merchant, subtotal, tax, service_charge, discount, total, allocation, manual_extras, created_by)
  values (p_expense, coalesce(r->>'merchant', ''), (r->>'subtotal')::bigint, coalesce((r->>'tax')::bigint, 0),
          coalesce((r->>'service_charge')::bigint, 0), coalesce((r->>'discount')::bigint, 0), (r->>'total')::bigint,
          coalesce(r->>'allocation', 'proportional'), coalesce(r->'manual_extras', '[]'), auth.uid());

  for it in select * from jsonb_array_elements(r->'items') loop
    -- This receipt's old items are gone (deleted above), so a client id still in use belongs to another
    -- receipt (e.g. copied by a recurring occurrence) or repeats in this payload: give the item a fresh id.
    item := nullif(it->>'id', '')::uuid;
    if item is null or exists (select 1 from receipt_items where id = item) then item := gen_random_uuid(); end if;
    insert into receipt_items (id, receipt_id, position, name, quantity, unit_price, total_price)
    values (item, p_expense, pos, it->>'name', coalesce((it->>'quantity')::numeric, 1),
            (it->>'unit_price')::bigint, (it->>'total_price')::bigint)
    returning id into item;
    pos := pos + 1;
    items_sum := items_sum + (it->>'total_price')::bigint;
    for a in select * from jsonb_array_elements(coalesce(it->'assignees', '[]')) loop
      pu := nullif(a->>'user_id', '')::uuid;
      pg := nullif(a->>'guest_id', '')::uuid;
      if num_nonnulls(pu, pg) <> 1 then raise exception 'each assignee needs exactly one of user_id or guest_id'; end if;
      if pg is not null and not usable_guest(pg) then raise exception 'unknown or already linked guest %', pg; end if;
      if not (case when ex.group_id is not null then is_participant_of(ex.group_id, pu, pg)
                   else exists (select 1 from expense_splits s where s.expense_id = p_expense and (s.user_id = pu or s.guest_id = pg))
                     or exists (select 1 from expense_payers s where s.expense_id = p_expense and (s.user_id = pu or s.guest_id = pg)) end) then
        raise exception 'assignee % is not part of this expense', coalesce(pu, pg);
      end if;
      insert into receipt_item_assignments (item_id, user_id, guest_id, portion) values (item, pu, pg, coalesce((a->>'portion')::int, 1));
    end loop;
  end loop;
  if items_sum <> (r->>'subtotal')::bigint then raise exception 'items must add up to the subtotal'; end if;
end $$;
