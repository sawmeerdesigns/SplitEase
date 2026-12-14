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
