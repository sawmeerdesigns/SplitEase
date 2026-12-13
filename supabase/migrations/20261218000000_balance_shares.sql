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
grant select, insert, delete on public.balance_shares to authenticated;
grant update (payload, qr, updated_at) on public.balance_shares to authenticated;

-- The only public read: one link, by exact token. A group link stops working once its sharer leaves the group.
create or replace function public.get_balance_share(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select s.payload || jsonb_build_object('qr', s.qr, 'updated_at', s.updated_at)
  from balance_shares s
  where s.token = p_token
    and (s.kind = 'friend' or exists (select 1 from group_members m where m.group_id = s.subject_id and m.user_id = s.created_by));
$$;
revoke all on function public.get_balance_share(text) from public;
grant execute on function public.get_balance_share(text) to authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then grant execute on function public.get_balance_share(text) to anon; end if;
end $$;
