-- Receipt photos on public balance links.
-- The receipts bucket is private and its paths carry user and expense ids, so the link never points at it.
-- Instead the sharer's app copies each bill's receipt into shared-receipts/<link token>/<n>.jpg, and the
-- link's payload only says "receipt n". Anyone holding the link can read those copies while it is live;
-- "Stop sharing" removes them (and a stopped or orphaned link's copies can't be read anyway).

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

create policy shared_receipts_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'shared-receipts' and public.balance_share_live((storage.foldername(name))[1]));
create policy shared_receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shared-receipts' and public.owns_balance_share((storage.foldername(name))[1]));
create policy shared_receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'shared-receipts' and public.owns_balance_share((storage.foldername(name))[1]));
create policy shared_receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shared-receipts' and public.owns_balance_share((storage.foldername(name))[1]));
