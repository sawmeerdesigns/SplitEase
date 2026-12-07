-- Batch C: account settings, profile pictures, removing group members, and notifications for
-- expenses (new / edited / deleted) and membership changes, filtered by each person's preferences.

-- ---------- Profile: picture + notification preferences ----------
-- avatar_path: object in the private "avatars" bucket, always under the owner's own folder.
-- notification_prefs: {"expenses": bool, "groups": bool, "payments": bool}; a missing key means on.
alter table public.profiles
  add column avatar_path text,
  add column notification_prefs jsonb not null default '{}';
alter table public.profiles add constraint profiles_avatar_path_check check (avatar_path is null or avatar_path like id::text || '/%');
alter table public.profiles add constraint profiles_notification_prefs_check check (jsonb_typeof(notification_prefs) = 'object');
alter table public.profiles add constraint profiles_name_check check (length(trim(name)) between 1 and 80) not valid;

-- ---------- Removing a group member ----------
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

-- You can leave; the group's creator can remove anyone else whose balance in the group is exactly zero.
drop policy gm_delete on public.group_members;
create policy gm_delete on public.group_members for delete to authenticated using (
  user_id = auth.uid()
  or (exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid()) and member_balance(group_id, user_id, guest_id) = 0)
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
  where u is not null and u <> new.user_id;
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
