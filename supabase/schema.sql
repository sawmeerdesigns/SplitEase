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

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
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
  user_id uuid not null references public.profiles (id),
  amount bigint not null check (amount >= 0),
  primary key (expense_id, user_id)
);

create table public.expense_splits (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  amount bigint not null check (amount >= 0),
  primary key (expense_id, user_id)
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
  from_id uuid not null references public.profiles (id),
  to_id uuid not null references public.profiles (id),
  amount bigint not null check (amount > 0),
  currency text not null check (currency in ('NPR','INR','USD','EUR','GBP')),
  method text not null check (method in ('Cash','Bank Transfer','Digital Wallet')),
  date timestamptz not null default now(),
  created_by uuid not null default auth.uid() references public.profiles (id),
  check (from_id <> to_id)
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

create index on public.group_members (user_id);
create index on public.activity (group_id);
create index on public.activity (expense_id);
create index on public.expenses (group_id);
create index on public.expense_payers (user_id);
create index on public.expense_splits (user_id);
create index on public.expense_comments (expense_id);
create index on public.settlements (group_id);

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

-- Atomic expense write: expense row + payers + splits in one transaction, with every rule enforced server-side.
create or replace function public.save_expense(e jsonb, payers jsonb, splits jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := (e->>'id')::uuid;
  gid uuid := nullif(e->>'group_id', '')::uuid;
  amt bigint := (e->>'amount')::bigint;
  old_gid uuid;
  r jsonb;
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
  if gid is null and not exists (select 1 from jsonb_array_elements(payers || splits) x where (x->>'user_id')::uuid = auth.uid()) then
    raise exception 'you must be a payer or in the split of a non-group expense';
  end if;
  for r in select * from jsonb_array_elements(payers || splits) loop
    if (r->>'amount')::bigint < 0 then raise exception 'negative share'; end if;
    if gid is not null and not exists (select 1 from group_members where group_id = gid and user_id = (r->>'user_id')::uuid) then
      raise exception 'participant % is not a member of this group', r->>'user_id';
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
  insert into expense_payers (expense_id, user_id, amount)
    select eid, (x->>'user_id')::uuid, (x->>'amount')::bigint from jsonb_array_elements(payers) x;
  insert into expense_splits (expense_id, user_id, amount)
    select eid, (x->>'user_id')::uuid, (x->>'amount')::bigint from jsonb_array_elements(splits) x;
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
  is_group_member(group_id) or exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid())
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

-- settlements: immutable once recorded. Group members, or the two parties for non-group ones.
-- Group settlements: you and BOTH parties must be members. Non-group: you must be one of the parties.
create or replace function public.is_member_of(gid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = uid);
$$;
create policy settlements_select on public.settlements for select to authenticated using (
  case when group_id is null then auth.uid() in (from_id, to_id) else is_group_member(group_id) end
);
create policy settlements_insert on public.settlements for insert to authenticated with check (
  created_by = auth.uid() and case
    when group_id is null then auth.uid() in (from_id, to_id)
    else is_group_member(group_id) and is_member_of(group_id, from_id) and is_member_of(group_id, to_id)
  end
);
create policy settlements_delete on public.settlements for delete to authenticated using (created_by = auth.uid());

-- activity (audit log): write as yourself; read your own, your groups', and expenses you can see.
create policy activity_select on public.activity for select to authenticated using (
  user_id = auth.uid() or (group_id is not null and is_group_member(group_id)) or (expense_id is not null and can_access_expense(expense_id))
);
create policy activity_insert on public.activity for insert to authenticated with check (
  user_id = auth.uid()
  and (group_id is null or is_group_member(group_id))
  and (expense_id is null or can_access_expense(expense_id))
);

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.expense_payers, public.expense_splits from authenticated;
revoke insert, update on public.expenses from authenticated; -- save_expense() is the only write path
revoke update on public.settlements, public.activity from authenticated;
grant execute on function public.save_expense(jsonb, jsonb, jsonb), public.find_profile_by_email(text) to authenticated;

-- ---------- Receipts storage (private; each user writes under their own uid/ folder) ----------

insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict do nothing;
create policy receipts_write on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy receipts_read on storage.objects for select to authenticated using (
  bucket_id = 'receipts' and public.can_access_expense(nullif(regexp_replace(storage.filename(name), '\.jpg$', ''), '')::uuid)
);
