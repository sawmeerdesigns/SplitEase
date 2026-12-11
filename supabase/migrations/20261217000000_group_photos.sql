-- Group photos: a group can have a picture, shown in place of its icon.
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
