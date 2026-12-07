-- SplitEase schema. Run once in Supabase → SQL Editor.
-- Money is bigint minor units (paisa/cents). Never numeric/float for amounts.

create extension if not exists pgcrypto;

-- ---------- Tables ----------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  name text not null,
  color text not null default '#0F766E',
  default_currency text not null default 'NPR' check (default_currency in ('NPR','INR','USD','EUR','GBP')),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  emoji text not null default '👥',
  color text not null default '#0F766E',
  currency text not null check (currency in ('NPR','INR','USD','EUR','GBP')),
  simplify_debts boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

-- Guests: people without an account. Permanent unique id; never auto-merged with anyone.
create table public.guest_profiles (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references public.profiles (id),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  note text not null default '' check (length(note) <= 200), -- optional contact info / how you know them
  linked_profile_id uuid references public.profiles (id) on delete set null,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Participant rows (members, payers, splits, settlement parties) carry exactly one of a profile or a guest.
create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  guest_id uuid references public.guest_profiles (id) on delete cascade,
  constraint group_members_one_participant check (num_nonnulls(user_id, guest_id) = 1),
  constraint group_members_user_key unique (group_id, user_id),
  constraint group_members_guest_key unique (group_id, guest_id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups (id) on delete cascade, -- null = non-group expense
  description text not null check (length(description) between 1 and 200),
  category text not null default 'general',
  amount bigint not null check (amount > 0),
  currency text not null check (currency in ('NPR','INR','USD','EUR','GBP')),
  original_amount bigint not null check (original_amount > 0),
  original_currency text not null check (original_currency in ('NPR','INR','USD','EUR','GBP')),
  exchange_rate numeric(18, 8) not null default 1 check (exchange_rate > 0),
  split_mode text not null check (split_mode in ('equal','exact','percent','shares','adjust')),
  split_inputs jsonb not null default '[]',
  payer_inputs jsonb not null default '[]', -- payer amounts as typed, in original_currency (re-edit)
  date timestamptz not null default now(),
  notes text not null default '',
  receipt_url text,
  recurring text not null default 'none' check (recurring in ('none','weekly','monthly')),
  last_recurred_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles (id),
  deleted_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.expense_payers (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid references public.profiles (id),
  amount bigint not null check (amount >= 0),
  guest_id uuid references public.guest_profiles (id),
  constraint expense_payers_one_participant check (num_nonnulls(user_id, guest_id) = 1),
  constraint expense_payers_user_key unique (expense_id, user_id),
  constraint expense_payers_guest_key unique (expense_id, guest_id)
);

create table public.expense_splits (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid references public.profiles (id),
  amount bigint not null check (amount >= 0),
  guest_id uuid references public.guest_profiles (id),
  constraint expense_splits_one_participant check (num_nonnulls(user_id, guest_id) = 1),
  constraint expense_splits_user_key unique (expense_id, user_id),
  constraint expense_splits_guest_key unique (expense_id, guest_id)
);

create table public.expense_comments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id),
  text text not null check (length(text) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups (id) on delete cascade,
  from_id uuid references public.profiles (id),
  to_id uuid references public.profiles (id),
  amount bigint not null check (amount > 0),
  currency text not null check (currency in ('NPR','INR','USD','EUR','GBP')),
  method text not null check (method in ('Cash','Bank Transfer','Digital Wallet')),
  date timestamptz not null default now(),
  created_by uuid not null default auth.uid() references public.profiles (id),
  from_guest_id uuid references public.guest_profiles (id),
  to_guest_id uuid references public.guest_profiles (id),
  -- pending until the recipient confirms; only confirmed payments count towards balances
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  note text not null default '' check (length(note) <= 500),
  confirmed_at timestamptz,
  rejected_at timestamptz,
  check (from_id <> to_id),
  constraint settlements_from_one check (num_nonnulls(from_id, from_guest_id) = 1),
  constraint settlements_to_one check (num_nonnulls(to_id, to_guest_id) = 1),
  constraint settlements_guest_check check (from_guest_id <> to_guest_id)
);

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id),
  group_id uuid references public.groups (id) on delete cascade,
  expense_id uuid references public.expenses (id) on delete cascade,
  type text not null,
  text text not null, -- "@{uuid}" tokens are rendered as "You" / first name by the client
  category text,
  at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null, -- settlement_reported | settlement_confirmed | settlement_rejected (more in later batches)
  title text not null,
  message text not null default '',
  actor_id uuid references public.profiles (id) on delete set null,
  group_id uuid references public.groups (id) on delete cascade,
  expense_id uuid references public.expenses (id) on delete cascade,
  settlement_id uuid references public.settlements (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.payment_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references public.profiles (id) on delete cascade,
  provider_name text not null check (length(trim(provider_name)) between 1 and 40), -- eSewa, Khalti, bank…
  account_display_name text not null default '' check (length(account_display_name) <= 80),
  qr_path text check (qr_path is null or qr_path like user_id::text || '/%'), -- object in the payment-qr bucket
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index on public.group_members (user_id);
create index on public.activity (group_id);
create index on public.activity (expense_id);
create index on public.expenses (group_id);
create index on public.expense_payers (user_id);
create index on public.expense_splits (user_id);
create index on public.expense_comments (expense_id);
create index on public.settlements (group_id);
create index on public.guest_profiles (created_by);
create index on public.group_members (guest_id);
create index on public.expense_payers (guest_id);
create index on public.expense_splits (guest_id);
create index on public.notifications (user_id, created_at);

-- group_id and created_by never change once an expense exists (blocks moving debts into a foreign group).
create or replace function public.expenses_guard() returns trigger language plpgsql as $$
begin
  if new.group_id is distinct from old.group_id or new.created_by is distinct from old.created_by then
    raise exception 'group_id and created_by are immutable';
  end if;
  new.updated_at = now();
  return new;
end $$;
create trigger expenses_guard before update on public.expenses for each row execute function public.expenses_guard();

-- A group's creator never changes (only the creator may delete it, cascading every member's history).
create or replace function public.groups_guard() returns trigger language plpgsql as $$
begin
  if new.created_by is distinct from old.created_by then raise exception 'created_by is immutable'; end if;
  return new;
end $$;
create trigger groups_guard before update on public.groups for each row execute function public.groups_guard();

-- created_by never changes; the link fields change only inside link_guest() (security definer, so
-- current_user is the function owner there, never the API role).
create or replace function public.guest_profiles_guard() returns trigger language plpgsql as $$
begin
  if new.created_by is distinct from old.created_by then raise exception 'created_by is immutable'; end if;
  if (new.linked_profile_id is distinct from old.linked_profile_id or new.linked_at is distinct from old.linked_at)
     and current_user in ('authenticated', 'anon') then
    raise exception 'use link_guest() to link a guest to an account';
  end if;
  new.updated_at = now();
  return new;
end $$;
create trigger guest_profiles_guard before update on public.guest_profiles for each row execute function public.guest_profiles_guard();

-- Status timestamps are server-stamped on insert; later changes go through respond_settlement() only.
create or replace function public.settlements_stamp() returns trigger language plpgsql as $$
begin
  new.confirmed_at = case when new.status = 'confirmed' then now() end;
  new.rejected_at = null;
  return new;
end $$;
create trigger settlements_stamp before insert on public.settlements for each row execute function public.settlements_stamp();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
create trigger payment_profiles_touch before update on public.payment_profiles for each row execute function public.touch_updated_at();

-- ---------- RLS helpers (security definer avoids recursive policy evaluation) ----------

create or replace function public.is_group_member(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid());
$$;

create or replace function public.can_access_expense(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from expenses e where e.id = eid and (
      e.created_by = auth.uid()
      or (e.group_id is not null and is_group_member(e.group_id))
      or exists (select 1 from expense_payers p where p.expense_id = e.id and p.user_id = auth.uid())
      or exists (select 1 from expense_splits s where s.expense_id = e.id and s.user_id = auth.uid())
    )
  );
$$;

-- True when `uid` is you, or shares a group, an expense or a settlement with you.
create or replace function public.shares_with(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with mine as (
    select expense_id from expense_payers where user_id = auth.uid()
    union select expense_id from expense_splits where user_id = auth.uid()
    union select id from expenses where created_by = auth.uid()
  )
  select uid = auth.uid()
    or exists (select 1 from group_members a join group_members b using (group_id) where a.user_id = auth.uid() and b.user_id = uid)
    or exists (select 1 from expense_payers p join mine m using (expense_id) where p.user_id = uid)
    or exists (select 1 from expense_splits s join mine m using (expense_id) where s.user_id = uid)
    or exists (select 1 from settlements x where (x.from_id = auth.uid() and x.to_id = uid) or (x.to_id = auth.uid() and x.from_id = uid));
$$;

-- Exact-email lookup for "Add friend" (no directory listing).
create or replace function public.find_profile_by_email(p_email text)
returns table (id uuid, email text, name text, color text)
language sql stable security definer set search_path = public as $$
  select p.id, p.email, p.name, p.color from profiles p
  where auth.uid() is not null and lower(p.email) = lower(trim(p_email)) limit 1;
$$;

-- Is this participant (a profile or a guest) a member of the group? Answers only the group's own members.
create or replace function public.is_participant_of(gid uuid, uid uuid, guest uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_group_member(gid) and exists (select 1 from group_members where group_id = gid and (user_id = uid or guest_id = guest));
$$;

-- A guest is visible to its creator and to anyone sharing a group, an expense or a settlement with it.
create or replace function public.can_see_guest(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guest_profiles g where g.id = gid and g.created_by = auth.uid())
    or exists (select 1 from group_members m where m.guest_id = gid and is_group_member(m.group_id))
    or exists (select 1 from expense_payers p where p.guest_id = gid and can_access_expense(p.expense_id))
    or exists (select 1 from expense_splits s where s.guest_id = gid and can_access_expense(s.expense_id))
    or exists (select 1 from settlements x where gid in (x.from_guest_id, x.to_guest_id)
               and (auth.uid() in (x.from_id, x.to_id) or (x.group_id is not null and is_group_member(x.group_id))));
$$;

-- A guest that can be put into new rows: visible to you and not yet linked to an account.
create or replace function public.usable_guest(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_see_guest(gid) and exists (select 1 from guest_profiles where id = gid and linked_profile_id is null);
$$;

-- "Rs 1,234.50 NPR"-style text for notification messages. numeric, never float.
create or replace function public.money_text(amount bigint, currency text) returns text
language sql immutable as $$
  select to_char(amount / 100.0, 'FM999,999,999,990.00') || ' ' || currency;
$$;

create or replace function public.participant_name(uid uuid, guest uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select name from profiles where id = uid), (select display_name from guest_profiles where id = guest), 'Someone');
$$;
-- Only for definer functions (notifications): not callable over RPC, so it cannot look up arbitrary names.
revoke execute on function public.participant_name(uuid, uuid) from public, authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then revoke execute on function public.participant_name(uuid, uuid) from anon; end if;
end $$;

-- Atomic expense write: expense row + payers + splits in one transaction, with every rule enforced server-side.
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
end $$;

create or replace function public.respond_settlement(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  s settlements;
  target text := case when p_accept then 'confirmed' else 'rejected' end;
begin
  select * into s from settlements where id = p_id for update;
  if not found or s.to_id is distinct from auth.uid() then
    raise exception 'only the recipient can confirm or reject this payment';
  end if;
  if s.status = target then return; end if; -- retried push: already done
  if s.status <> 'pending' then raise exception 'this payment was already %', s.status; end if;
  update settlements set status = target,
    confirmed_at = case when p_accept then now() end,
    rejected_at = case when p_accept then null else now() end
  where id = p_id;
end $$;

-- Notifications for settlement reported / confirmed / rejected. Never notifies the person acting.
create or replace function public.notify_settlement() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor uuid := coalesce(auth.uid(), new.created_by);
  who text := participant_name(new.from_id, new.from_guest_id);
  amount text := money_text(new.amount, new.currency);
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' and new.to_id is not null and new.to_id <> actor then
      insert into notifications (user_id, type, title, message, actor_id, group_id, settlement_id)
      values (new.to_id, 'settlement_reported', 'Payment to confirm', who || ' says they paid you ' || amount || '. Confirm it once you have received it.', actor, new.group_id, new.id);
    elsif new.status = 'confirmed' and new.from_id is not null and new.from_id <> actor then
      insert into notifications (user_id, type, title, message, actor_id, group_id, settlement_id)
      values (new.from_id, 'settlement_confirmed', 'Payment recorded', participant_name(actor, null) || ' recorded your payment of ' || amount
        || case when actor is distinct from new.to_id then ' to ' || participant_name(new.to_id, new.to_guest_id) else '' end || '.', actor, new.group_id, new.id);
    end if;
  elsif new.status = 'pending' and old.status <> 'pending' and new.to_id is not null and new.to_id <> actor then
    -- link_guest() turned a payment to a guest into one to this account: the account must confirm it.
    insert into notifications (user_id, type, title, message, actor_id, group_id, settlement_id)
    values (new.to_id, 'settlement_reported', 'Payment to confirm', who || ' says they paid you ' || amount || '. Confirm it once you have received it.', actor, new.group_id, new.id);
  elsif new.status is distinct from old.status and new.status in ('confirmed', 'rejected') then
    insert into notifications (user_id, type, title, message, actor_id, group_id, settlement_id)
    select u, 'settlement_' || new.status,
      case when new.status = 'confirmed' then 'Payment confirmed' else 'Payment rejected' end,
      participant_name(new.to_id, null) || case when new.status = 'confirmed' then ' confirmed ' else ' rejected ' end
        || 'the payment of ' || amount || case when new.status = 'rejected' then '. Check with them, then record it again if needed.' else '.' end,
      actor, new.group_id, new.id
    from (select distinct u from unnest(array[new.from_id, new.created_by]) u) x
    where u is not null and u <> actor;
  end if;
  return null;
end $$;
create trigger settlements_notify after insert or update of status on public.settlements for each row execute function public.notify_settlement();

-- Link a guest to a registered account (creator only, atomic) ----------

create or replace function public.link_guest(p_guest uuid, p_profile uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  g guest_profiles;
  gs text := p_guest::text;
  ps text := p_profile::text;
begin
  select * into g from guest_profiles where id = p_guest for update;
  if not found or g.created_by is distinct from auth.uid() then
    raise exception 'only the person who added this guest can link it to an account';
  end if;
  if g.linked_profile_id is not null then raise exception 'this guest is already linked to an account'; end if;
  if not exists (select 1 from profiles where id = p_profile) then raise exception 'no such account'; end if;

  insert into group_members (group_id, user_id) select group_id, p_profile from group_members where guest_id = p_guest
    on conflict (group_id, user_id) do nothing;
  delete from group_members where guest_id = p_guest;

  -- Same expense has both the guest and the account: add the guest's share to the account's row.
  update expense_payers p set amount = p.amount + x.amount from expense_payers x
    where x.guest_id = p_guest and p.expense_id = x.expense_id and p.user_id = p_profile;
  delete from expense_payers x where x.guest_id = p_guest
    and exists (select 1 from expense_payers p where p.expense_id = x.expense_id and p.user_id = p_profile);
  update expense_payers set user_id = p_profile, guest_id = null where guest_id = p_guest;
  update expense_splits p set amount = p.amount + x.amount from expense_splits x
    where x.guest_id = p_guest and p.expense_id = x.expense_id and p.user_id = p_profile;
  delete from expense_splits x where x.guest_id = p_guest
    and exists (select 1 from expense_splits p where p.expense_id = x.expense_id and p.user_id = p_profile);
  update expense_splits set user_id = p_profile, guest_id = null where guest_id = p_guest;

  -- Re-edit inputs keep per-person entries by id. ponytail: if both were in one expense the guest's
  -- input entry is dropped (amounts above stay exact); re-editing that expense re-splits it.
  update expenses set
    split_inputs = (select coalesce(jsonb_agg(case when x->>'userId' = gs then jsonb_set(x, '{userId}', to_jsonb(ps)) else x end order by i), '[]')
      from jsonb_array_elements(split_inputs) with ordinality t(x, i)
      where not (x->>'userId' = gs and split_inputs @> jsonb_build_array(jsonb_build_object('userId', ps)))),
    payer_inputs = (select coalesce(jsonb_agg(case when x->>'userId' = gs then jsonb_set(x, '{userId}', to_jsonb(ps)) else x end order by i), '[]')
      from jsonb_array_elements(payer_inputs) with ordinality t(x, i)
      where not (x->>'userId' = gs and payer_inputs @> jsonb_build_array(jsonb_build_object('userId', ps))))
  where split_inputs @> jsonb_build_array(jsonb_build_object('userId', gs))
     or payer_inputs @> jsonb_build_array(jsonb_build_object('userId', gs));

  -- A payment between the guest and this same account becomes a self-payment that nets to zero: drop it.
  delete from settlements where (from_guest_id = p_guest and to_id = p_profile) or (to_guest_id = p_guest and from_id = p_profile);
  update settlements set from_id = p_profile, from_guest_id = null where from_guest_id = p_guest;
  -- A payment to the guest was confirmed only because a guest cannot confirm. Now it goes to a real
  -- account, which must confirm it itself (unless that account recorded it): back to pending + notified.
  update settlements set to_id = p_profile, to_guest_id = null,
    status = case when created_by is distinct from p_profile then 'pending' else status end,
    confirmed_at = case when created_by is distinct from p_profile then null else confirmed_at end
  where to_guest_id = p_guest;

  update activity set text = replace(text, '@{' || gs || '}', '@{' || ps || '}') where text like '%@{' || gs || '}%';
  update guest_profiles set linked_profile_id = p_profile, linked_at = now() where id = p_guest;
end $$;

-- ---------- Row-Level Security ----------
-- Policies are written so that INSERT ... ON CONFLICT (upsert) also passes: the SELECT policy must
-- accept the *new* row from its own columns, before helper functions can see it in the table.

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_payers enable row level security;
alter table public.expense_splits enable row level security;
alter table public.expense_comments enable row level security;
alter table public.settlements enable row level security;
alter table public.activity enable row level security;
alter table public.guest_profiles enable row level security;
alter table public.notifications enable row level security;
alter table public.payment_profiles enable row level security;

-- profiles: only yourself and people you share something with. Friend lookup goes through find_profile_by_email().
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or shares_with(id));
-- email must be your own sign-in email: nobody can squat someone else's address (friend lookup, unique key).
create policy profiles_insert on public.profiles for insert to authenticated with check (id = auth.uid() and email = auth.email());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and email = auth.email());

-- groups: members read/update; anyone signed in can create (as themselves); creator deletes.
create policy groups_select on public.groups for select to authenticated using (created_by = auth.uid() or is_group_member(id));
create policy groups_insert on public.groups for insert to authenticated with check (created_by = auth.uid());
create policy groups_update on public.groups for update to authenticated using (is_group_member(id)) with check (is_group_member(id));
create policy groups_delete on public.groups for delete to authenticated using (created_by = auth.uid());

-- group_members: fellow members see each other; the creator or an existing member adds people; you can leave.
create policy gm_select on public.group_members for select to authenticated using (
  user_id = auth.uid() or is_group_member(group_id)
  or exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid())
);
create policy gm_insert on public.group_members for insert to authenticated with check (
  (is_group_member(group_id) or exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid()))
  and (guest_id is null or usable_guest(guest_id))
);

create policy gm_delete on public.group_members for delete to authenticated using (user_id = auth.uid());

-- expenses: writes go through save_expense(); direct policies kept tight as defence in depth.
create policy expenses_select on public.expenses for select to authenticated using (
  created_by = auth.uid() or (group_id is not null and is_group_member(group_id)) or can_access_expense(id)
);
create policy expenses_insert on public.expenses for insert to authenticated with check (
  created_by = auth.uid() and (group_id is null or is_group_member(group_id))
);
create policy expenses_update on public.expenses for update to authenticated
  using (can_access_expense(id)) with check (group_id is null or is_group_member(group_id));
create policy expenses_delete on public.expenses for delete to authenticated using (created_by = auth.uid());

-- payers / splits: readable with their expense; written only by save_expense() (security definer).
create policy payers_select on public.expense_payers for select to authenticated using (can_access_expense(expense_id));
create policy splits_select on public.expense_splits for select to authenticated using (can_access_expense(expense_id));

-- comments: readable with the expense; write only as yourself.
create policy comments_select on public.expense_comments for select to authenticated using (user_id = auth.uid() or can_access_expense(expense_id));
create policy comments_insert on public.expense_comments for insert to authenticated with check (user_id = auth.uid() and can_access_expense(expense_id));
create policy comments_delete on public.expense_comments for delete to authenticated using (user_id = auth.uid());

-- settlements: amounts immutable once recorded; status changes only via respond_settlement().
-- Group settlements: you and BOTH parties must be members. Non-group: you must be one of the parties.
-- Status rule: a payment to a registered person starts pending and only that recipient confirms it
-- (or records it as received themselves). A guest can't confirm, so a payment TO a guest is recorded
-- as confirmed directly by whoever records it.
create or replace function public.is_member_of(gid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = uid);
$$;
create policy settlements_select on public.settlements for select to authenticated using (
  case when group_id is null then auth.uid() in (from_id, to_id) else is_group_member(group_id) end
);
create policy settlements_insert on public.settlements for insert to authenticated with check (
  created_by = auth.uid()
  and (from_guest_id is null or usable_guest(from_guest_id))
  and (to_guest_id is null or usable_guest(to_guest_id))
  and case
    when group_id is null then auth.uid() in (from_id, to_id)
    else is_group_member(group_id) and is_participant_of(group_id, from_id, from_guest_id) and is_participant_of(group_id, to_id, to_guest_id)
  end
  and case status
    when 'confirmed' then to_id = auth.uid() or to_guest_id is not null
    when 'pending' then to_id is not null and to_id <> auth.uid()
    else false
  end
);
-- The recorder may withdraw a payment still pending, or one they recorded as its recipient / to a guest.
create policy settlements_delete on public.settlements for delete to authenticated using (
  created_by = auth.uid() and (status = 'pending' or to_id = auth.uid() or to_guest_id is not null)
);


-- activity (audit log): write as yourself; read your own, your groups', and expenses you can see.
create policy activity_select on public.activity for select to authenticated using (
  user_id = auth.uid() or (group_id is not null and is_group_member(group_id)) or (expense_id is not null and can_access_expense(expense_id))
);
create policy activity_insert on public.activity for insert to authenticated with check (
  user_id = auth.uid()
  and (group_id is null or is_group_member(group_id))
  and (expense_id is null or can_access_expense(expense_id))
);

-- guests: visible to their creator and to anyone sharing a group / expense / settlement with them.
create policy guests_select on public.guest_profiles for select to authenticated using (created_by = auth.uid() or can_see_guest(id));
create policy guests_insert on public.guest_profiles for insert to authenticated with check (created_by = auth.uid() and linked_profile_id is null);
create policy guests_update on public.guest_profiles for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());


create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Payment details: yours, and those of people you share a group, an expense or a settlement with.
create policy payment_profiles_select on public.payment_profiles for select to authenticated using (user_id = auth.uid() or shares_with(user_id));
create policy payment_profiles_insert on public.payment_profiles for insert to authenticated with check (user_id = auth.uid());
create policy payment_profiles_update on public.payment_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy payment_profiles_delete on public.payment_profiles for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.expense_payers, public.expense_splits from authenticated;
revoke insert, update on public.expenses from authenticated; -- save_expense() is the only write path
revoke update on public.settlements, public.activity from authenticated;
grant execute on function public.save_expense(jsonb, jsonb, jsonb), public.find_profile_by_email(text) to authenticated;
revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated; -- created only by the trigger
grant execute on function public.respond_settlement(uuid, boolean), public.link_guest(uuid, uuid) to authenticated;

-- ---------- Receipts storage (private; each user writes under their own uid/ folder) ----------

insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict do nothing;
create policy receipts_write on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy receipts_read on storage.objects for select to authenticated using (
  bucket_id = 'receipts' and public.can_access_expense(nullif(regexp_replace(storage.filename(name), '\.jpg$', ''), '')::uuid)
);

-- ---------- Payment QR storage (private; <uid>/... written by its owner, read by people sharing with them) ----------

insert into storage.buckets (id, name, public) values ('payment-qr', 'payment-qr', false) on conflict do nothing;
create policy payment_qr_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
create policy payment_qr_update on storage.objects for update to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
create policy payment_qr_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
create policy payment_qr_read on storage.objects for select to authenticated using (
  bucket_id = 'payment-qr' and case
    when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.shares_with(((storage.foldername(name))[1])::uuid)
    else false
  end
);
