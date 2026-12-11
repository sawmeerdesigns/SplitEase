-- Public expense summaries: "Share summary → link" opens a read-only page for anyone with the link, no account needed.
-- The row is a snapshot the sharer's app builds (names, amounts, who owes whom; no emails, notes, comments or receipts).
-- Nobody can list rows: the page reads one summary by its unguessable token through get_shared_summary().
create table public.shared_summaries (
  -- 122 random bits from the server (gen_random_uuid), never chosen by the app
  token text primary key default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[A-Za-z0-9_-]{22,64}$'),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 20000),
  created_at timestamptz not null default now()
);
create index shared_summaries_expense_idx on public.shared_summaries (expense_id);
alter table public.shared_summaries enable row level security;

-- Only someone who can see the expense may publish it, and only as themselves.
create policy shared_summaries_insert on public.shared_summaries for insert to authenticated
  with check (created_by = auth.uid() and can_access_expense(expense_id));
-- Your own links: to list or revoke them.
create policy shared_summaries_select_own on public.shared_summaries for select to authenticated using (created_by = auth.uid());
create policy shared_summaries_delete_own on public.shared_summaries for delete to authenticated using (created_by = auth.uid());
grant select, insert, delete on public.shared_summaries to authenticated;

-- The only public read: one summary, by exact token. Deleted expenses are not shown.
create or replace function public.get_shared_summary(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select s.payload || jsonb_build_object('shared_at', s.created_at)
  from shared_summaries s join expenses e on e.id = s.expense_id
  where s.token = p_token and e.deleted_at is null;
$$;
revoke all on function public.get_shared_summary(text) from public;
grant execute on function public.get_shared_summary(text) to authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then grant execute on function public.get_shared_summary(text) to anon; end if;
end $$;
