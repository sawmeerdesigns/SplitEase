-- Privacy: keep less, show receipts on public links for a short time only.
--
-- 1. ai_expense_sessions logged every sentence typed into the expense assistant. The app never reads it back,
--    so it isn't kept any more (data minimisation): the table and its rows go.
-- 2. Receipt photos on a public balance link: anyone with the link sees them for 2 hours after the sharer last
--    shared it (Share balances in the app). After that only people who belong to the link's group (or the
--    two people on a friend link) can see them, signed in. Background refreshes after a sync don't reopen them.

drop table if exists public.ai_expense_sessions;

alter table public.balance_shares add column receipts_until timestamptz not null default now() + interval '2 hours';
-- The app can't pick its own window: it inserts only these columns (receipts_until takes the default).
revoke insert on public.balance_shares from authenticated;
grant insert (token, created_by, kind, subject_id, payload, qr) on public.balance_shares to authenticated;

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

drop policy shared_receipts_read on storage.objects;
create policy shared_receipts_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'shared-receipts' and public.balance_share_receipts_visible((storage.foldername(name))[1]));

-- The page shows "sign in to see it" instead of a broken picture once the window closes.
create or replace function public.get_balance_share(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select s.payload || jsonb_build_object('qr', s.qr, 'updated_at', s.updated_at, 'receipts_until', s.receipts_until)
  from balance_shares s
  where s.token = p_token
    and (s.kind = 'friend' or exists (select 1 from group_members m where m.group_id = s.subject_id and m.user_id = s.created_by));
$$;
