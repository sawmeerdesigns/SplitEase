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
