-- Review fixes for the guests/settlements migration:
-- * link_guest(): a confirmed payment to a guest goes back to pending when the guest becomes an account,
--   so nobody can create a confirmed payment to a person who never confirmed it (they get notified).
-- * notify_settlement(): names who recorded a payment; notifies on the pending reversion above.
-- * is_participant_of() answers only group members; participant_name() is no longer callable over RPC.

-- Is this participant (a profile or a guest) a member of the group? Answers only the group's own members.
create or replace function public.is_participant_of(gid uuid, uid uuid, guest uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_group_member(gid) and exists (select 1 from group_members where group_id = gid and (user_id = uid or guest_id = guest));
$$;


-- participant_name(): only for definer functions (notifications), not callable over RPC.
revoke execute on function public.participant_name(uuid, uuid) from public, authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then revoke execute on function public.participant_name(uuid, uuid) from anon; end if;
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
      values (new.from_id, 'settlement_confirmed', 'Payment recorded', participant_name(actor, null) || ' recorded your payment of ' || amount
        || case when actor is distinct from new.to_id then ' to ' || participant_name(new.to_id, new.to_guest_id) else '' end || '.', actor, new.group_id, new.id);
    end if;
  elsif new.status = 'pending' and old.status <> 'pending' and new.to_id is not null and new.to_id <> actor then
    -- link_guest() turned a payment to a guest into one to this account: the account must confirm it.
    insert into notifications (user_id, type, title, message, actor_id, group_id, settlement_id)
    values (new.to_id, 'settlement_reported', 'Payment to confirm', who || ' says they paid you ' || amount || '. Confirm it once you have received it.', actor, new.group_id, new.id);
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
  -- A payment to the guest was confirmed only because a guest cannot confirm. Now it goes to a real
  -- account, which must confirm it itself (unless that account recorded it): back to pending + notified.
  update settlements set to_id = p_profile, to_guest_id = null,
    status = case when created_by is distinct from p_profile then 'pending' else status end,
    confirmed_at = case when created_by is distinct from p_profile then null else confirmed_at end
  where to_guest_id = p_guest;

  update activity set text = replace(text, '@{' || gs || '}', '@{' || ps || '}') where text like '%@{' || gs || '}%';
  update guest_profiles set linked_profile_id = p_profile, linked_at = now() where id = p_guest;
end $$;
