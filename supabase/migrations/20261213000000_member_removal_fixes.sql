-- Batch C review fixes.
-- 1. Removing a member no longer freezes old expenses: save_expense() accepts, for a current member editing,
--    participants already on the stored expense, and a soft delete only sets the tombstone.
-- 2. The creator cannot remove someone who is on a live recurring expense of the group (each occurrence
--    would be rejected and sync would loop); stop or edit that expense first.
-- 3. Expense notifications are de-duplicated: repeated activity rows don't spam participants.

create or replace function public.save_expense(e jsonb, payers jsonb, splits jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := (e->>'id')::uuid;
  gid uuid := nullif(e->>'group_id', '')::uuid;
  amt bigint := (e->>'amount')::bigint;
  old_gid uuid;
  existed boolean;
  r jsonb;
  pu uuid;
  pg uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select group_id into old_gid from expenses where id = eid;
  existed := found;
  if existed then
    if not can_access_expense(eid) then raise exception 'no access to this expense'; end if;
    if old_gid is distinct from gid then raise exception 'an expense cannot move between groups'; end if;
  elsif gid is not null and not is_group_member(gid) then
    raise exception 'you are not a member of this group';
  end if;
  -- Deleting a stored expense only sets its tombstone: payers/splits stay as stored, so an expense whose
  -- participants have since left the group can always be deleted (by a current member, for a group expense).
  if existed and nullif(e->>'deleted_at', '') is not null then
    if gid is not null and not is_group_member(gid) then raise exception 'you are not a member of this group'; end if;
    update expenses set deleted_at = coalesce(deleted_at, (e->>'deleted_at')::timestamptz) where id = eid;
    return;
  end if;
  -- A non-group expense must involve you: nobody can create debts between two other people.
  if gid is null and not exists (select 1 from jsonb_array_elements(payers || splits) x where nullif(x->>'user_id', '')::uuid = auth.uid()) then
    raise exception 'you must be a payer or in the split of a non-group expense';
  end if;
  for r in select * from jsonb_array_elements(payers || splits) loop
    pu := nullif(r->>'user_id', '')::uuid;
    pg := nullif(r->>'guest_id', '')::uuid;
    if num_nonnulls(pu, pg) <> 1 then raise exception 'each participant needs exactly one of user_id or guest_id'; end if;
    if (r->>'amount')::bigint < 0 then raise exception 'negative share'; end if;
    if pg is not null and not usable_guest(pg) then raise exception 'unknown or already linked guest %', pg; end if;
    -- A current member, or (for a current member editing) someone already on the stored expense who has
    -- since left: old expenses stay editable, but nobody outside the group can be added to an expense.
    if gid is not null and not is_participant_of(gid, pu, pg) and not (existed and is_group_member(gid) and (
         exists (select 1 from expense_payers x where x.expense_id = eid and (x.user_id = pu or x.guest_id = pg))
      or exists (select 1 from expense_splits x where x.expense_id = eid and (x.user_id = pu or x.guest_id = pg)))) then
      raise exception 'participant % is not a member of this group', coalesce(pu, pg);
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
  insert into expense_payers (expense_id, user_id, guest_id, amount)
    select eid, nullif(x->>'user_id', '')::uuid, nullif(x->>'guest_id', '')::uuid, (x->>'amount')::bigint from jsonb_array_elements(payers) x;
  insert into expense_splits (expense_id, user_id, guest_id, amount)
    select eid, nullif(x->>'user_id', '')::uuid, nullif(x->>'guest_id', '')::uuid, (x->>'amount')::bigint from jsonb_array_elements(splits) x;
  -- An expense no longer split by item drops its itemised receipt (save_expense_receipt() writes it).
  if e->>'split_mode' <> 'items' then delete from expense_receipts where expense_id = eid; end if;
end $$;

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
  where u is not null and u <> new.user_id
    -- Repeated activity rows for one expense (each with a new id) don't pile up: one unread per kind per 10 min.
    and not exists (select 1 from notifications n where n.user_id = u and n.expense_id = e.id and n.type = new.type
                    and n.read_at is null and n.created_at > now() - interval '10 minutes');
  return null;
end $$;

-- Is this participant on a live recurring expense of the group? Its future occurrences would include them.
create or replace function public.in_recurring_expense(gid uuid, uid uuid, guest uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from expenses e where e.group_id = gid and e.deleted_at is null and e.recurring <> 'none' and (
    exists (select 1 from expense_payers p where p.expense_id = e.id and (p.user_id = uid or p.guest_id = guest))
    or exists (select 1 from expense_splits s where s.expense_id = e.id and (s.user_id = uid or s.guest_id = guest))));
$$;

drop policy gm_delete on public.group_members;
create policy gm_delete on public.group_members for delete to authenticated using (
  user_id = auth.uid()
  or (exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid()) and member_balance(group_id, user_id, guest_id) = 0
      and not in_recurring_expense(group_id, user_id, guest_id))
);
