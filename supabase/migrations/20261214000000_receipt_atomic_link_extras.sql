-- Integration review fixes.
-- 1. save_expense() takes an items expense's receipt (e.receipt) and writes it in the same transaction, so a
--    rejected receipt can no longer leave the expense half-saved.
-- 2. save_expense_receipt() accepts an assignee already on the stored payers/splits (same rule as
--    save_expense(): a removed member kept on an old expense), not only current group members.
-- 3. Linking a guest also moves their manual tax/service/discount entry (expense_receipts.manual_extras).

create or replace function public.save_expense(e jsonb, payers jsonb, splits jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := (e->>'id')::uuid;
  gid uuid := nullif(e->>'group_id', '')::uuid;
  amt bigint := (e->>'amount')::bigint;
  old_gid uuid;
  existed boolean;
  r jsonb;
  pu uuid;
  pg uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select group_id into old_gid from expenses where id = eid;
  existed := found;
  if existed then
    if not can_access_expense(eid) then raise exception 'no access to this expense'; end if;
    if old_gid is distinct from gid then raise exception 'an expense cannot move between groups'; end if;
  elsif gid is not null and not is_group_member(gid) then
    raise exception 'you are not a member of this group';
  end if;
  -- Deleting a stored expense only sets its tombstone: payers/splits stay as stored, so an expense whose
  -- participants have since left the group can always be deleted (by a current member, for a group expense).
  if existed and nullif(e->>'deleted_at', '') is not null then
    if gid is not null and not is_group_member(gid) then raise exception 'you are not a member of this group'; end if;
    update expenses set deleted_at = coalesce(deleted_at, (e->>'deleted_at')::timestamptz) where id = eid;
    return;
  end if;
  -- A non-group expense must involve you: nobody can create debts between two other people.
  if gid is null and not exists (select 1 from jsonb_array_elements(payers || splits) x where nullif(x->>'user_id', '')::uuid = auth.uid()) then
    raise exception 'you must be a payer or in the split of a non-group expense';
  end if;
  for r in select * from jsonb_array_elements(payers || splits) loop
    pu := nullif(r->>'user_id', '')::uuid;
    pg := nullif(r->>'guest_id', '')::uuid;
    if num_nonnulls(pu, pg) <> 1 then raise exception 'each participant needs exactly one of user_id or guest_id'; end if;
    if (r->>'amount')::bigint < 0 then raise exception 'negative share'; end if;
    if pg is not null and not usable_guest(pg) then raise exception 'unknown or already linked guest %', pg; end if;
    -- A current member, or (for a current member editing) someone already on the stored expense who has
    -- since left: old expenses stay editable, but nobody outside the group can be added to an expense.
    if gid is not null and not is_participant_of(gid, pu, pg) and not (existed and is_group_member(gid) and (
         exists (select 1 from expense_payers x where x.expense_id = eid and (x.user_id = pu or x.guest_id = pg))
      or exists (select 1 from expense_splits x where x.expense_id = eid and (x.user_id = pu or x.guest_id = pg)))) then
      raise exception 'participant % is not a member of this group', coalesce(pu, pg);
    end if;
  end loop;
  if (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(payers) x) <> amt
     or (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(splits) x) <> amt then
    raise exception 'payers and splits must each add up to the expense amount';
  end if;

  insert into expenses (id, group_id, description, category, amount, currency, original_amount, original_currency, exchange_rate,
                        split_mode, split_inputs, payer_inputs, date, notes, receipt_url, recurring, last_recurred_at, created_by, deleted_at)
  values (eid, gid, e->>'description', e->>'category', amt, e->>'currency', (e->>'original_amount')::bigint, e->>'original_currency',
          (e->>'exchange_rate')::numeric, e->>'split_mode', coalesce(e->'split_inputs', '[]'), coalesce(e->'payer_inputs', '[]'), (e->>'date')::timestamptz,
          coalesce(e->>'notes', ''), e->>'receipt_url', e->>'recurring', nullif(e->>'last_recurred_at', '')::timestamptz,
          auth.uid(), nullif(e->>'deleted_at', '')::timestamptz)
  on conflict (id) do update set
    description = excluded.description, category = excluded.category, amount = excluded.amount, currency = excluded.currency,
    original_amount = excluded.original_amount, original_currency = excluded.original_currency, exchange_rate = excluded.exchange_rate,
    split_mode = excluded.split_mode, split_inputs = excluded.split_inputs, payer_inputs = excluded.payer_inputs, date = excluded.date, notes = excluded.notes,
    receipt_url = excluded.receipt_url, recurring = excluded.recurring, last_recurred_at = excluded.last_recurred_at,
    deleted_at = coalesce(expenses.deleted_at, excluded.deleted_at); -- a stale offline edit can't un-delete

  delete from expense_payers where expense_id = eid;
  delete from expense_splits where expense_id = eid;
  insert into expense_payers (expense_id, user_id, guest_id, amount)
    select eid, nullif(x->>'user_id', '')::uuid, nullif(x->>'guest_id', '')::uuid, (x->>'amount')::bigint from jsonb_array_elements(payers) x;
  insert into expense_splits (expense_id, user_id, guest_id, amount)
    select eid, nullif(x->>'user_id', '')::uuid, nullif(x->>'guest_id', '')::uuid, (x->>'amount')::bigint from jsonb_array_elements(splits) x;
  -- An expense no longer split by item drops its itemised receipt. An items expense may carry its receipt
  -- in e.receipt: written here, in the same transaction, so a rejected receipt rolls the whole edit back.
  if e->>'split_mode' <> 'items' then delete from expense_receipts where expense_id = eid;
  elsif jsonb_typeof(e->'receipt') = 'object' then perform save_expense_receipt(eid, e->'receipt');
  end if;
end $$;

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
      -- On the stored payers/splits (save_expense() already vetted them, including a removed member kept on
      -- an old expense), or for a group expense a current member.
      if not (exists (select 1 from expense_splits s where s.expense_id = p_expense and (s.user_id = pu or s.guest_id = pg))
           or exists (select 1 from expense_payers s where s.expense_id = p_expense and (s.user_id = pu or s.guest_id = pg))
           or (ex.group_id is not null and is_participant_of(ex.group_id, pu, pg))) then
        raise exception 'assignee % is not part of this expense', coalesce(pu, pg);
      end if;
      insert into receipt_item_assignments (item_id, user_id, guest_id, portion) values (item, pu, pg, coalesce((a->>'portion')::int, 1));
    end loop;
  end loop;
  if items_sum <> (r->>'subtotal')::bigint then raise exception 'items must add up to the subtotal'; end if;
end $$;

create or replace function public.receipt_assignments_follow_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.linked_profile_id is not null and old.linked_profile_id is null then
    update receipt_item_assignments p set portion = least(p.portion + x.portion, 1000) from receipt_item_assignments x
      where x.guest_id = new.id and p.item_id = x.item_id and p.user_id = new.linked_profile_id;
    delete from receipt_item_assignments x where x.guest_id = new.id
      and exists (select 1 from receipt_item_assignments p where p.item_id = x.item_id and p.user_id = new.linked_profile_id);
    update receipt_item_assignments set user_id = new.linked_profile_id, guest_id = null where guest_id = new.id;
    -- Manual extras are keyed by id: move the guest's entry to the account, adding to its own if it has one.
    update expense_receipts set manual_extras = (
      select coalesce(jsonb_agg(jsonb_build_object('userId', u, 'amount', amt) order by i), '[]')
      from (select case when x->>'userId' = new.id::text then new.linked_profile_id::text else x->>'userId' end u,
                   sum((x->>'amount')::bigint) amt, min(i) i
            from jsonb_array_elements(manual_extras) with ordinality t(x, i) group by 1) m)
    where manual_extras @> jsonb_build_array(jsonb_build_object('userId', new.id::text));
  end if;
  return null;
end $$;
