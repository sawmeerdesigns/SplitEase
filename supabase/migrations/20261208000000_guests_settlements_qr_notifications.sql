-- Batch A: guest participants, settlement confirmation, payment QR profiles, notifications.
-- Participant model: every participant row carries exactly one of user_id (a registered profile) or
-- guest_id (a guest_profiles row), enforced by CHECK num_nonnulls(...) = 1.

-- ---------- Guests ----------

create table public.guest_profiles (
  id uuid primary key default gen_random_uuid(), -- permanent unique id, never reused or merged
  created_by uuid not null default auth.uid() references public.profiles (id),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  note text not null default '' check (length(note) <= 200), -- optional contact info / how you know them
  linked_profile_id uuid references public.profiles (id) on delete set null,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.guest_profiles (created_by);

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

-- ---------- Participant columns ----------

alter table public.group_members drop constraint group_members_pkey;
alter table public.group_members
  alter column user_id drop not null,
  add column guest_id uuid references public.guest_profiles (id) on delete cascade,
  add constraint group_members_one_participant check (num_nonnulls(user_id, guest_id) = 1),
  add constraint group_members_user_key unique (group_id, user_id),
  add constraint group_members_guest_key unique (group_id, guest_id);
create index on public.group_members (guest_id);

alter table public.expense_payers drop constraint expense_payers_pkey;
alter table public.expense_payers
  alter column user_id drop not null,
  add column guest_id uuid references public.guest_profiles (id),
  add constraint expense_payers_one_participant check (num_nonnulls(user_id, guest_id) = 1),
  add constraint expense_payers_user_key unique (expense_id, user_id),
  add constraint expense_payers_guest_key unique (expense_id, guest_id);
create index on public.expense_payers (guest_id);

alter table public.expense_splits drop constraint expense_splits_pkey;
alter table public.expense_splits
  alter column user_id drop not null,
  add column guest_id uuid references public.guest_profiles (id),
  add constraint expense_splits_one_participant check (num_nonnulls(user_id, guest_id) = 1),
  add constraint expense_splits_user_key unique (expense_id, user_id),
  add constraint expense_splits_guest_key unique (expense_id, guest_id);
create index on public.expense_splits (guest_id);

-- ---------- Settlements: guests + confirmation workflow ----------

alter table public.settlements
  alter column from_id drop not null,
  alter column to_id drop not null,
  add column from_guest_id uuid references public.guest_profiles (id),
  add column to_guest_id uuid references public.guest_profiles (id),
  add column status text not null default 'confirmed' check (status in ('pending','confirmed','rejected')),
  add column note text not null default '' check (length(note) <= 500),
  add column confirmed_at timestamptz,
  add column rejected_at timestamptz,
  add constraint settlements_from_one check (num_nonnulls(from_id, from_guest_id) = 1),
  add constraint settlements_to_one check (num_nonnulls(to_id, to_guest_id) = 1),
  add constraint settlements_guest_check check (from_guest_id <> to_guest_id);
-- Settlements recorded before this migration were final: they stay confirmed. New ones start pending.
update public.settlements set confirmed_at = date where status = 'confirmed';
alter table public.settlements alter column status set default 'pending';

-- Status timestamps are server-stamped on insert; later changes go through respond_settlement() only.
create or replace function public.settlements_stamp() returns trigger language plpgsql as $$
begin
  new.confirmed_at = case when new.status = 'confirmed' then now() end;
  new.rejected_at = null;
  return new;
end $$;
create trigger settlements_stamp before insert on public.settlements for each row execute function public.settlements_stamp();

-- ---------- Notifications ----------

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
create index on public.notifications (user_id, created_at);

-- ---------- Payment QR profiles ----------

create table public.payment_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references public.profiles (id) on delete cascade,
  provider_name text not null check (length(trim(provider_name)) between 1 and 40), -- eSewa, Khalti, bank…
  account_display_name text not null default '' check (length(account_display_name) <= 80),
  qr_path text check (qr_path is null or qr_path like user_id::text || '/%'), -- object in the payment-qr bucket
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
create trigger payment_profiles_touch before update on public.payment_profiles for each row execute function public.touch_updated_at();

-- ---------- Helpers ----------

-- Is this participant (a profile or a guest) a member of the group?
create or replace function public.is_participant_of(gid uuid, uid uuid, guest uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and (user_id = uid or guest_id = guest));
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

-- ---------- save_expense: participants are {user_id} or {guest_id} ----------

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

-- ---------- Settlement confirmation: only the recipient confirms or rejects ----------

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
      values (new.from_id, 'settlement_confirmed', 'Payment recorded', participant_name(new.to_id, new.to_guest_id) || ' recorded your payment of ' || amount || '.', actor, new.group_id, new.id);
    end if;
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

-- ---------- Link a guest to a registered account (creator only, atomic) ----------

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
  update settlements set to_id = p_profile, to_guest_id = null where to_guest_id = p_guest;

  update activity set text = replace(text, '@{' || gs || '}', '@{' || ps || '}') where text like '%@{' || gs || '}%';
  update guest_profiles set linked_profile_id = p_profile, linked_at = now() where id = p_guest;
end $$;

-- ---------- RLS ----------

alter table public.guest_profiles enable row level security;
alter table public.notifications enable row level security;
alter table public.payment_profiles enable row level security;

create policy guests_select on public.guest_profiles for select to authenticated using (created_by = auth.uid() or can_see_guest(id));
create policy guests_insert on public.guest_profiles for insert to authenticated with check (created_by = auth.uid() and linked_profile_id is null);
create policy guests_update on public.guest_profiles for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());

drop policy gm_insert on public.group_members;
create policy gm_insert on public.group_members for insert to authenticated with check (
  (is_group_member(group_id) or exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid()))
  and (guest_id is null or usable_guest(guest_id))
);

-- Group settlements: you and BOTH parties must be members. Non-group: you must be one of the parties.
-- Status rule: a payment to a registered person starts pending and only that recipient confirms it
-- (or records it as received themselves). A guest can't confirm, so a payment TO a guest is recorded
-- as confirmed directly by whoever records it.
drop policy settlements_insert on public.settlements;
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
drop policy settlements_delete on public.settlements;
create policy settlements_delete on public.settlements for delete to authenticated using (
  created_by = auth.uid() and (status = 'pending' or to_id = auth.uid() or to_guest_id is not null)
);

create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Payment details: yours, and those of people you share a group, an expense or a settlement with.
create policy payment_profiles_select on public.payment_profiles for select to authenticated using (user_id = auth.uid() or shares_with(user_id));
create policy payment_profiles_insert on public.payment_profiles for insert to authenticated with check (user_id = auth.uid());
create policy payment_profiles_update on public.payment_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy payment_profiles_delete on public.payment_profiles for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.guest_profiles, public.payment_profiles to authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated; -- created only by the trigger
grant execute on function public.respond_settlement(uuid, boolean), public.link_guest(uuid, uuid) to authenticated;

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
