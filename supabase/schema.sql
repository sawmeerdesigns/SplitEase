-- SplitEase schema. Run once in Supabase → SQL Editor.
-- Money is bigint minor units (paisa/cents). Never numeric/float for amounts.

create extension if not exists pgcrypto;

-- ---------- Tables ----------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  name text not null constraint profiles_name_check check (length(trim(name)) between 1 and 80),
  color text not null default '#0F766E',
  default_currency text not null default 'NPR' check (default_currency in ('NPR','INR','USD','EUR','GBP')),
  created_at timestamptz not null default now(),
  -- object in the private "avatars" bucket, always under the owner's own folder
  avatar_path text constraint profiles_avatar_path_check check (avatar_path is null or avatar_path like id::text || '/%'),
  -- {"expenses": bool, "groups": bool, "payments": bool}; a missing key means on
  notification_prefs jsonb not null default '{}' constraint profiles_notification_prefs_check check (jsonb_typeof(notification_prefs) = 'object')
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
  split_mode text not null check (split_mode in ('equal','exact','percent','shares','adjust','items')),
  split_inputs jsonb not null default '[]',
  payer_inputs jsonb not null default '[]', -- payer amounts as typed, in original_currency (re-edit)
  date timestamptz not null default now(),
  notes text not null default '',
  receipt_url text constraint expenses_receipt_url_check check (
    receipt_url is null or receipt_url ~ ('^storage:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' || id::text || '\.jpg$')),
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
  if new.currency is distinct from old.currency and (exists (select 1 from expenses where group_id = old.id) or exists (select 1 from settlements where group_id = old.id)) then
    raise exception 'a group''s currency can''t change once it has expenses or payments';
  end if;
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
  select is_group_member(gid) and exists (select 1 from group_members where group_id = gid and user_id = uid);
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
revoke insert, update, delete on public.expenses from authenticated; -- save_expense() is the only write path (deletes are tombstones)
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
-- Own folder too: a new expense's photo is upserted before save_expense() creates the row.
create policy receipts_read on storage.objects for select to authenticated using (
  bucket_id = 'receipts' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or case when storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
       then public.can_access_expense(left(storage.filename(name), 36)::uuid) else false end)
);
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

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

-- ---------- Item-based split: the itemised bill behind a 'items' expense ----------
-- Amounts are minor units in the expense's original currency. Written only by save_expense_receipt().
create table public.expense_receipts (
  expense_id uuid primary key references public.expenses (id) on delete cascade,
  merchant text not null default '' check (length(merchant) <= 120),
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
create trigger receipt_assignments_follow_link after update of linked_profile_id on public.guest_profiles
  for each row execute function public.receipt_assignments_follow_link();

alter table public.expense_receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.receipt_item_assignments enable row level security;

-- Receipts: readable by whoever can see the expense; written only by save_expense_receipt().
create policy expense_receipts_select on public.expense_receipts for select to authenticated using (can_access_expense(expense_id));
create policy receipt_items_select on public.receipt_items for select to authenticated using (can_access_expense(receipt_id));
create policy receipt_item_assignments_select on public.receipt_item_assignments for select to authenticated using (
  exists (select 1 from receipt_items i where i.id = item_id and can_access_expense(i.receipt_id))
);

revoke all on public.expense_receipts, public.receipt_items, public.receipt_item_assignments from authenticated;
grant select on public.expense_receipts, public.receipt_items, public.receipt_item_assignments to authenticated;
revoke execute on function public.save_expense_receipt(uuid, jsonb), public.receipt_assignments_follow_link() from public;
grant execute on function public.save_expense_receipt(uuid, jsonb) to authenticated;

-- ---------- Batch C: removing a group member, notifications for expenses and membership, profile pictures ----------
-- A member's net balance in a group's base currency: what they paid minus their shares, plus confirmed
-- payments they made minus confirmed payments they received. Answers only the group's own members.
create or replace function public.member_balance(gid uuid, uid uuid, guest uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select case when not is_group_member(gid) then null else
      coalesce((select sum(p.amount) from expense_payers p join expenses e on e.id = p.expense_id
                where e.group_id = gid and e.deleted_at is null and (p.user_id = uid or p.guest_id = guest)), 0)
    - coalesce((select sum(s.amount) from expense_splits s join expenses e on e.id = s.expense_id
                where e.group_id = gid and e.deleted_at is null and (s.user_id = uid or s.guest_id = guest)), 0)
    + coalesce((select sum(amount) from settlements where group_id = gid and status = 'confirmed' and (from_id = uid or from_guest_id = guest)), 0)
    - coalesce((select sum(amount) from settlements where group_id = gid and status = 'confirmed' and (to_id = uid or to_guest_id = guest)), 0)
  end;
$$;

-- Is this participant on a live recurring expense of the group? Its future occurrences would include them.
create or replace function public.in_recurring_expense(gid uuid, uid uuid, guest uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_group_member(gid) and exists (select 1 from expenses e where e.group_id = gid and e.deleted_at is null and e.recurring <> 'none' and (
    exists (select 1 from expense_payers p where p.expense_id = e.id and (p.user_id = uid or p.guest_id = guest))
    or exists (select 1 from expense_splits s where s.expense_id = e.id and (s.user_id = uid or s.guest_id = guest))));
$$;

-- You can leave; the group's creator can remove anyone else whose balance in the group is exactly zero
-- and who is on no recurring expense there (its next occurrences would include someone outside the group).
create policy gm_delete on public.group_members for delete to authenticated using (
  user_id = auth.uid()
  or (exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid()) and member_balance(group_id, user_id, guest_id) = 0
      and not in_recurring_expense(group_id, user_id, guest_id))
);

-- ---------- Notifications ----------
-- Preferences: a notification of a muted kind is never stored.
create or replace function public.notifications_respect_prefs() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  kind text := case when new.type like 'expense%' then 'expenses' when new.type like 'member%' then 'groups' when new.type like 'settlement%' then 'payments' end;
begin
  if kind is not null and exists (select 1 from profiles where id = new.user_id and notification_prefs ->> kind = 'false') then
    return null;
  end if;
  return new;
end $$;
create trigger notifications_respect_prefs before insert on public.notifications for each row execute function public.notifications_respect_prefs();

-- Expense added / edited / deleted: the client logs one activity row per change (insert-once, so a retried
-- push never notifies twice). Everyone in the expense except the actor is told. The message is built here
-- from the stored expense, never from the client's activity text.
create or replace function public.notify_expense_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e expenses;
  verb text;
begin
  if new.expense_id is null or new.type not in ('expense_created', 'expense_updated', 'expense_deleted') then return null; end if;
  select * into e from expenses where id = new.expense_id;
  if not found then return null; end if;
  verb := case new.type when 'expense_created' then ' added "' when 'expense_updated' then ' edited "' else ' deleted "' end;
  insert into notifications (user_id, type, title, message, actor_id, group_id, expense_id)
  select u, new.type,
    case new.type when 'expense_created' then 'New expense' when 'expense_updated' then 'Expense edited' else 'Expense deleted' end,
    participant_name(new.user_id, null) || verb || e.description || '" (' || money_text(e.amount, e.currency) || ')'
      || coalesce(' in ' || (select name from groups where id = e.group_id), '') || '.',
    new.user_id, e.group_id, e.id
  from (select user_id u from expense_payers where expense_id = e.id union select user_id from expense_splits where expense_id = e.id) x
  where u is not null and u <> new.user_id
    -- Repeated activity rows for one expense (each with a new id) don't pile up: one unread per kind per 10 min.
    and not exists (select 1 from notifications n where n.user_id = u and n.expense_id = e.id and n.type = new.type
                    and n.read_at is null and n.created_at > now() - interval '10 minutes');
  return null;
end $$;
create trigger activity_notify after insert on public.activity for each row execute function public.notify_expense_activity();

-- Member added / removed: the person concerned is told (not when they joined or left themselves).
create or replace function public.notify_membership() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r group_members := case when tg_op = 'INSERT' then new else old end;
  actor uuid := auth.uid();
  gname text := (select name from groups where id = r.group_id);
begin
  if r.user_id is null or actor is null or r.user_id = actor or gname is null then return null; end if;
  insert into notifications (user_id, type, title, message, actor_id, group_id)
  values (r.user_id,
    case when tg_op = 'INSERT' then 'member_added' else 'member_removed' end,
    case when tg_op = 'INSERT' then 'Added to a group' else 'Removed from a group' end,
    participant_name(actor, null) || case when tg_op = 'INSERT' then ' added you to "' else ' removed you from "' end || gname || '".',
    actor, case when tg_op = 'INSERT' then r.group_id end); -- a removed member can no longer open the group
  return null;
end $$;
create trigger group_members_notify after insert or delete on public.group_members for each row execute function public.notify_membership();

-- ---------- Profile pictures storage (private; <uid>/... written by its owner, read by people sharing with them) ----------
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false) on conflict do nothing;
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_read on storage.objects for select to authenticated using (
  bucket_id = 'avatars' and case
    when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.shares_with(((storage.foldername(name))[1])::uuid)
    else false
  end
);

-- Buckets take only images, up to 5 MiB.
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
  where id in ('receipts', 'payment-qr', 'avatars');

-- ---------- Public share links: a names-only snapshot readable by exact token (get_shared_summary), never listable ----------
create table public.shared_summaries (
  -- 122 random bits from the server (gen_random_uuid), never chosen by the app
  token text primary key default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[A-Za-z0-9_-]{22,64}$'),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 20000),
  created_at timestamptz not null default now()
);
create index shared_summaries_expense_idx on public.shared_summaries (expense_id);
alter table public.shared_summaries enable row level security;

-- Only someone who can see the expense may publish it, and only as themselves.
create policy shared_summaries_insert on public.shared_summaries for insert to authenticated
  with check (created_by = auth.uid() and can_access_expense(expense_id));
-- Your own links: to list or revoke them.
create policy shared_summaries_select_own on public.shared_summaries for select to authenticated using (created_by = auth.uid());
create policy shared_summaries_delete_own on public.shared_summaries for delete to authenticated using (created_by = auth.uid());
grant select, insert, delete on public.shared_summaries to authenticated;

-- The only public read: one summary, by exact token. Deleted expenses are not shown.
create or replace function public.get_shared_summary(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select s.payload || jsonb_build_object('shared_at', s.created_at)
  from shared_summaries s join expenses e on e.id = s.expense_id
  where s.token = p_token and e.deleted_at is null;
$$;
revoke all on function public.get_shared_summary(text) from public;
grant execute on function public.get_shared_summary(text) to authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then grant execute on function public.get_shared_summary(text) to anon; end if;
end $$;

-- ---------- Group photos (private bucket; <group id>/... written and read by that group's members) ----------
-- photo_path: object in the private "group-photos" bucket, always under this group's own folder.
alter table public.groups add column photo_path text;
alter table public.groups add constraint groups_photo_path_check check (photo_path is null or photo_path like id::text || '/%');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('group-photos', 'group-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
  on conflict do nothing;
-- The folder must look like a uuid before it is cast, so a stray name can't make the policy throw.
create or replace function public.is_group_photo_member(name text) returns boolean
language sql stable set search_path = public as $$
  select case when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.is_group_member(((storage.foldername(name))[1])::uuid) else false end;
$$;
create policy group_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'group-photos' and public.is_group_photo_member(name));
create policy group_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'group-photos' and public.is_group_photo_member(name));
create policy group_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'group-photos' and public.is_group_photo_member(name))
  with check (bucket_id = 'group-photos' and public.is_group_photo_member(name));
create policy group_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'group-photos' and public.is_group_photo_member(name));

-- ---------- Public balance links (Group / Friend → Share balances): readable by exact token (get_balance_share), never listable ----------
-- Public balance links: Group → Share and Friend → Share open a read-only page (no account needed) with who
-- had what, what each person owes or gets back, who pays whom, and the sharer's own payment QR.
-- The payload is a snapshot the sharer's app builds with the app's own balance maths (display names only: no ids,
-- emails, notes, comments or receipts) and refreshes after every sync. One live link per group or friend per
-- person; "Stop sharing" deletes the row, so the link stops working at once.
-- Nobody can list rows: the page reads one link by its unguessable token through get_balance_share().
create table public.balance_shares (
  -- 122 random bits from the server (gen_random_uuid), never chosen by the app
  token text primary key default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[A-Za-z0-9_-]{22,64}$'),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('group', 'friend')),
  -- the group id, or the friend's profile / guest id
  subject_id uuid not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 300000),
  -- the sharer's own payment QR at share time: { provider, name, image (data: URI) }; null = none
  qr jsonb check (qr is null or (jsonb_typeof(qr) = 'object' and octet_length(qr::text) <= 1500000)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- anyone with the link sees its receipt photos until then; open_balance_share_receipts() reopens 2 hours
  receipts_until timestamptz not null default now() + interval '2 hours',
  unique (created_by, kind, subject_id)
);
alter table public.balance_shares enable row level security;

-- Only as yourself, and a group link only for a group you're in.
create policy balance_shares_insert on public.balance_shares for insert to authenticated
  with check (created_by = auth.uid() and (kind = 'friend' or is_group_member(subject_id)));
-- Your own links: to refresh, list or stop them.
create policy balance_shares_select_own on public.balance_shares for select to authenticated using (created_by = auth.uid());
create policy balance_shares_update_own on public.balance_shares for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid() and (kind = 'friend' or is_group_member(subject_id)));
create policy balance_shares_delete_own on public.balance_shares for delete to authenticated using (created_by = auth.uid());
grant select, delete on public.balance_shares to authenticated;
grant insert (token, created_by, kind, subject_id, payload, qr) on public.balance_shares to authenticated;
grant update (payload, qr, updated_at) on public.balance_shares to authenticated;

-- The only public read: one link, by exact token. A group link stops working once its sharer leaves the group.
create or replace function public.get_balance_share(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select s.payload || jsonb_build_object('qr', s.qr, 'updated_at', s.updated_at, 'receipts_until', s.receipts_until)
  from balance_shares s
  where s.token = p_token
    and (s.kind = 'friend' or exists (select 1 from group_members m where m.group_id = s.subject_id and m.user_id = s.created_by));
$$;
revoke all on function public.get_balance_share(text) from public;
grant execute on function public.get_balance_share(text) to authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then grant execute on function public.get_balance_share(text) to anon; end if;
end $$;

-- ---------- Receipt photos on public balance links ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shared-receipts', 'shared-receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict do nothing;

-- A live link: the row exists, and a group link's sharer is still in the group (as get_balance_share()).
create or replace function public.balance_share_live(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from balance_shares s
    where s.token = p_token
      and (s.kind = 'friend' or exists (select 1 from group_members m where m.group_id = s.subject_id and m.user_id = s.created_by)));
$$;
-- Only the link's own sharer writes its folder.
create or replace function public.owns_balance_share(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from balance_shares s where s.token = p_token and s.created_by = auth.uid());
$$;
revoke all on function public.balance_share_live(text), public.owns_balance_share(text) from public;
grant execute on function public.balance_share_live(text), public.owns_balance_share(text) to authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then grant execute on function public.balance_share_live(text) to anon; end if;
end $$;

create policy shared_receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shared-receipts' and public.owns_balance_share((storage.foldername(name))[1]));
create policy shared_receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'shared-receipts' and public.owns_balance_share((storage.foldername(name))[1]));
create policy shared_receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shared-receipts' and public.owns_balance_share((storage.foldername(name))[1]));

-- Receipts on a link: anyone for 2 hours after the sharer shares it, then the link's own people, signed in.
-- The sharer reopens the 2 hours by sharing again. Fixed length: the app can't choose the time.
create or replace function public.open_balance_share_receipts(p_token text) returns void
language sql volatile security definer set search_path = public as $$
  update balance_shares set receipts_until = now() + interval '2 hours' where token = p_token and created_by = auth.uid();
$$;
revoke all on function public.open_balance_share_receipts(text) from public;
grant execute on function public.open_balance_share_receipts(text) to authenticated;

-- Who may open a link's receipt copies: anyone while the window is open, then only its own people, signed in.
create or replace function public.balance_share_receipts_visible(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from balance_shares s
    where s.token = p_token
      and (s.kind = 'friend' or exists (select 1 from group_members m where m.group_id = s.subject_id and m.user_id = s.created_by))
      and (s.receipts_until > now()
        or (auth.uid() is not null and (
          s.created_by = auth.uid()
          or (s.kind = 'group' and exists (select 1 from group_members m where m.group_id = s.subject_id and m.user_id = auth.uid()))
          or (s.kind = 'friend' and s.subject_id = auth.uid())))));
$$;
revoke all on function public.balance_share_receipts_visible(text) from public;
grant execute on function public.balance_share_receipts_visible(text) to authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then grant execute on function public.balance_share_receipts_visible(text) to anon; end if;
end $$;

create policy shared_receipts_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'shared-receipts' and public.balance_share_receipts_visible((storage.foldername(name))[1]));

-- ---------- Delete account ----------
-- Settings > Delete account. Removes the sign-in and everything that shows the person to others.
-- (The app first removes their profile picture and payment QR files through the Storage API; storage rows
-- can't be deleted from SQL.)
-- If nothing else points at them, the whole account goes (auth user, then profile and memberships by cascade).
-- If shared expenses, groups, payments or comments still name them, those stay for the other members' balances,
-- under "Deleted user": the profile is emptied and the sign-in is scrubbed and blocked.
create or replace function public.delete_my_account() returns void
language plpgsql volatile security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in to delete your account'; end if;
  delete from payment_profiles where user_id = uid;
  delete from notifications where user_id = uid;
  delete from balance_shares where created_by = uid;
  delete from shared_summaries where created_by = uid;
  begin
    delete from auth.users where id = uid;
  exception when foreign_key_violation then
    update profiles set name = 'Deleted user', email = uid::text || '@deleted.invalid', avatar_path = null, notification_prefs = '{}'
      where id = uid;
    delete from auth.identities where user_id = uid;
    delete from auth.sessions where user_id = uid;
    update auth.users set email = uid::text || '@deleted.invalid', encrypted_password = '', phone = null,
      raw_user_meta_data = '{}', banned_until = 'infinity', deleted_at = now()
      where id = uid;
  end;
end $$;
revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- Signed-in-only functions; sync fingerprint (20261222000000) ----------
-- 1. Owner-rights functions are for signed-in people only. They already return nothing to outsiders;
--    this stops logged-out callers reaching them at all. The public share page keeps its four.
do $$
declare f regprocedure; signed_in boolean;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proowner = current_user::regrole
      and p.proname not in ('get_shared_summary', 'get_balance_share', 'balance_share_live', 'balance_share_receipts_visible')
  loop
    signed_in := has_function_privilege('authenticated', f, 'execute'); -- keep what signed-in users had, no more
    execute format('revoke execute on function %s from public, anon', f);
    if signed_in then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;

-- 2. A short fingerprint of everything the caller can see in the tables the app syncs (RLS applies: it runs
--    as the caller). Same fingerprint as last time means nothing changed, so the app skips the full download.
create or replace function public.sync_fingerprint() returns text
language sql stable security invoker set search_path = public as $$
  select md5(string_agg(h, '' order by n)) from (
    select 1 n, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) h from groups t
    union all select 2, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from group_members t
    union all select 3, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from expenses t
    union all select 4, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from expense_payers t
    union all select 5, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from expense_splits t
    union all select 6, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from expense_comments t
    union all select 7, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from settlements t
    union all select 8, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from activity t
    union all select 9, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from guest_profiles t
    union all select 10, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from notifications t
    union all select 11, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from payment_profiles t
    union all select 12, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from expense_receipts t
    union all select 13, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from receipt_items t
    union all select 14, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from receipt_item_assignments t
    union all select 15, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) from profiles t
  ) x;
$$;
revoke execute on function public.sync_fingerprint() from public, anon;
grant execute on function public.sync_fingerprint() to authenticated;
