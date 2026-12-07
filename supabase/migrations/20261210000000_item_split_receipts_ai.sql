-- Batch B: item-based split ('items' split mode + itemised receipts), and the assistant's optional log.
-- Receipt images keep using the private "receipts" bucket (expenses.receipt_url), so no storage changes.

alter table public.expenses drop constraint expenses_split_mode_check;
alter table public.expenses add constraint expenses_split_mode_check check (split_mode in ('equal','exact','percent','shares','adjust','items'));

-- ---------- Item-based split: the itemised bill behind a 'items' expense ----------
-- Amounts are minor units in the expense's original currency. Written only by save_expense_receipt().
create table public.expense_receipts (
  expense_id uuid primary key references public.expenses (id) on delete cascade,
  merchant text not null default '' check (length(merchant) <= 120),
  receipt_date date,
  subtotal bigint not null check (subtotal >= 0),
  tax bigint not null default 0 check (tax >= 0),
  service_charge bigint not null default 0 check (service_charge >= 0),
  discount bigint not null default 0 check (discount >= 0),
  total bigint not null check (total > 0),
  allocation text not null default 'proportional' check (allocation in ('proportional','manual')),
  manual_extras jsonb not null default '[]', -- [{userId, amount}] net extras per person (manual allocation)
  created_by uuid not null default auth.uid() references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint expense_receipts_adds_up check (subtotal + tax + service_charge - discount = total)
);

create table public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.expense_receipts (expense_id) on delete cascade,
  position int not null check (position >= 0),
  name text not null check (length(name) between 1 and 120),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  unit_price bigint not null check (unit_price >= 0),
  total_price bigint not null check (total_price >= 0)
);
create index on public.receipt_items (receipt_id);

-- Who had an item; portion = weight (1 each = shared equally). Exactly one of a profile or a guest.
create table public.receipt_item_assignments (
  item_id uuid not null references public.receipt_items (id) on delete cascade,
  user_id uuid references public.profiles (id),
  guest_id uuid references public.guest_profiles (id),
  portion int not null default 1 check (portion > 0 and portion <= 1000),
  constraint receipt_item_assignments_one_participant check (num_nonnulls(user_id, guest_id) = 1),
  constraint receipt_item_assignments_user_key unique (item_id, user_id),
  constraint receipt_item_assignments_guest_key unique (item_id, guest_id)
);
create index on public.receipt_item_assignments (guest_id);

-- Optional assistant log: what was typed, what was understood, what the user did. Own rows only.
create table public.ai_expense_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  input_text text not null check (length(input_text) between 1 and 1000),
  source text not null check (source in ('local','llm')),
  parsed jsonb not null default '{}',
  outcome text not null check (outcome in ('confirmed','edited','cancelled')),
  expense_id uuid references public.expenses (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.ai_expense_sessions (user_id, created_at);

-- Replace an item-split expense's receipt atomically. Checks access, that the expense is split by item,
-- that the totals match the expense, and that every assignee is part of the expense.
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
  insert into expense_receipts (expense_id, merchant, receipt_date, subtotal, tax, service_charge, discount, total, allocation, manual_extras, created_by)
  values (p_expense, coalesce(r->>'merchant', ''), nullif(r->>'receipt_date', '')::date, (r->>'subtotal')::bigint, coalesce((r->>'tax')::bigint, 0),
          coalesce((r->>'service_charge')::bigint, 0), coalesce((r->>'discount')::bigint, 0), (r->>'total')::bigint,
          coalesce(r->>'allocation', 'proportional'), coalesce(r->'manual_extras', '[]'), auth.uid());

  for it in select * from jsonb_array_elements(r->'items') loop
    insert into receipt_items (id, receipt_id, position, name, quantity, unit_price, total_price)
    values (coalesce(nullif(it->>'id', '')::uuid, gen_random_uuid()), p_expense, pos, it->>'name', coalesce((it->>'quantity')::numeric, 1),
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

-- A guest linked to an account (link_guest()) keeps their item assignments, now under the account.
create or replace function public.receipt_assignments_follow_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.linked_profile_id is not null and old.linked_profile_id is null then
    update receipt_item_assignments p set portion = least(p.portion + x.portion, 1000) from receipt_item_assignments x
      where x.guest_id = new.id and p.item_id = x.item_id and p.user_id = new.linked_profile_id;
    delete from receipt_item_assignments x where x.guest_id = new.id
      and exists (select 1 from receipt_item_assignments p where p.item_id = x.item_id and p.user_id = new.linked_profile_id);
    update receipt_item_assignments set user_id = new.linked_profile_id, guest_id = null where guest_id = new.id;
  end if;
  return null;
end $$;
create trigger receipt_assignments_follow_link after update of linked_profile_id on public.guest_profiles
  for each row execute function public.receipt_assignments_follow_link();

alter table public.expense_receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.receipt_item_assignments enable row level security;
alter table public.ai_expense_sessions enable row level security;

-- Receipts: readable by whoever can see the expense; written only by save_expense_receipt().
create policy expense_receipts_select on public.expense_receipts for select to authenticated using (can_access_expense(expense_id));
create policy receipt_items_select on public.receipt_items for select to authenticated using (can_access_expense(receipt_id));
create policy receipt_item_assignments_select on public.receipt_item_assignments for select to authenticated using (
  exists (select 1 from receipt_items i where i.id = item_id and can_access_expense(i.receipt_id))
);
-- Assistant log: only your own rows, ever.
create policy ai_sessions_select on public.ai_expense_sessions for select to authenticated using (user_id = auth.uid());
create policy ai_sessions_insert on public.ai_expense_sessions for insert to authenticated with check (
  user_id = auth.uid() and (expense_id is null or can_access_expense(expense_id))
);
create policy ai_sessions_delete on public.ai_expense_sessions for delete to authenticated using (user_id = auth.uid());

revoke all on public.expense_receipts, public.receipt_items, public.receipt_item_assignments, public.ai_expense_sessions from authenticated;
grant select on public.expense_receipts, public.receipt_items, public.receipt_item_assignments to authenticated;
grant select, insert, delete on public.ai_expense_sessions to authenticated;
revoke execute on function public.save_expense_receipt(uuid, jsonb), public.receipt_assignments_follow_link() from public;
grant execute on function public.save_expense_receipt(uuid, jsonb) to authenticated;

create or replace function public.save_expense(e jsonb, payers jsonb, splits jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := (e->>'id')::uuid;
  gid uuid := nullif(e->>'group_id', '')::uuid;
  amt bigint := (e->>'amount')::bigint;
  old_gid uuid;
  r jsonb;
  pu uuid;
  pg uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select group_id into old_gid from expenses where id = eid;
  if found then
    if not can_access_expense(eid) then raise exception 'no access to this expense'; end if;
    if old_gid is distinct from gid then raise exception 'an expense cannot move between groups'; end if;
  elsif gid is not null and not is_group_member(gid) then
    raise exception 'you are not a member of this group';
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
    if gid is not null and not is_participant_of(gid, pu, pg) then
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
  -- An expense no longer split by item drops its itemised receipt (save_expense_receipt() writes it).
  if e->>'split_mode' <> 'items' then delete from expense_receipts where expense_id = eid; end if;
end $$;
