-- QA fixes.
-- 1. receipts_read: the uploader can read their own folder. A new expense's photo is uploaded (upsert) before
--    save_expense() creates the row, and an upsert must pass the SELECT policy, so it was always refused.
--    The file-name cast is guarded, so one non-uuid object name can't break every scan of the bucket.
-- 2. receipts: owners can delete their own objects (a removed photo can be deleted).
-- 3. receipt_url is null or one of our storage paths for this expense, never an external URL.
-- 4. Expenses are only soft-deleted through save_expense() (which checks membership): no direct DELETE.
-- 5. A group's currency can't change once it has expenses or payments (it would relabel every amount).
-- 6. is_member_of() / in_recurring_expense() answer only about groups you are in.
-- 7. Buckets take only images, up to 5 MiB.

drop policy receipts_read on storage.objects;
create policy receipts_read on storage.objects for select to authenticated using (
  bucket_id = 'receipts' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or case when storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
       then public.can_access_expense(left(storage.filename(name), 36)::uuid) else false end)
);
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

alter table public.expenses add constraint expenses_receipt_url_check check (
  receipt_url is null or receipt_url ~ ('^storage:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' || id::text || '\.jpg$')
) not valid;

revoke delete on public.expenses from authenticated;

create or replace function public.groups_guard() returns trigger language plpgsql as $$
begin
  if new.created_by is distinct from old.created_by then raise exception 'created_by is immutable'; end if;
  if new.currency is distinct from old.currency and (exists (select 1 from expenses where group_id = old.id) or exists (select 1 from settlements where group_id = old.id)) then
    raise exception 'a group''s currency can''t change once it has expenses or payments';
  end if;
  return new;
end $$;

create or replace function public.is_member_of(gid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_group_member(gid) and exists (select 1 from group_members where group_id = gid and user_id = uid);
$$;

create or replace function public.in_recurring_expense(gid uuid, uid uuid, guest uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_group_member(gid) and exists (select 1 from expenses e where e.group_id = gid and e.deleted_at is null and e.recurring <> 'none' and (
    exists (select 1 from expense_payers p where p.expense_id = e.id and (p.user_id = uid or p.guest_id = guest))
    or exists (select 1 from expense_splits s where s.expense_id = e.id and (s.user_id = uid or s.guest_id = guest))));
$$;

update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
  where id in ('receipts', 'payment-qr', 'avatars');
