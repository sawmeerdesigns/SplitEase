// RLS + save_expense regression suite: runs schema.sql in in-memory Postgres (PGlite) as 3 users.
// Supabase specifics are stubbed: auth.uid() reads a session setting; storage.objects is a plain RLS table.
// Also checks that schema.sql == every migration applied in order (same tables, constraints, policies, functions, grants).
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8').replace(/create extension[^;]*;/, '');
const STUB = `create role authenticated nologin; create role anon nologin; create schema auth; create table auth.users(id uuid primary key, email text, encrypted_password text, phone text, raw_user_meta_data jsonb, banned_until timestamptz, deleted_at timestamptz);
create table auth.identities(user_id uuid references auth.users on delete cascade); create table auth.sessions(user_id uuid references auth.users on delete cascade);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
create function auth.email() returns text language sql stable security definer as $$ select email from auth.users where id = auth.uid() $$;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid default auth.uid(), unique (bucket_id, name));
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name,'/'))[array_length(string_to_array(name,'/'),1)] $$;
grant usage on schema auth, storage, public to authenticated; grant select, insert, update, delete on storage.objects to authenticated;`;
const boot = async (files) => {
  const pg = new PGlite();
  await pg.exec(STUB);
  for (const f of files) await pg.exec(read(f)).catch((e) => { console.log(`XXXX ${f}: ${e.message}`); process.exit(1); });
  return pg;
};
const db = await boot(['../schema.sql']);

// schema.sql must stay equivalent to the migrations (column order and NOT VALID aside).
const CATALOG = `
select 'col '||table_name||'.'||column_name||' '||data_type||' '||is_nullable||' '||coalesce(column_default,'') x from information_schema.columns where table_schema='public'
union all select 'con '||conrelid::regclass||' '||conname||' '||replace(pg_get_constraintdef(oid),' NOT VALID','') from pg_constraint where connamespace='public'::regnamespace
union all select 'pol '||schemaname||'.'||tablename||' '||policyname||' '||cmd||' '||coalesce(qual,'')||' '||coalesce(with_check,'') from pg_policies
union all select 'fn '||proname||' '||md5(prosrc)||' '||prosecdef from pg_proc where pronamespace='public'::regnamespace
union all select 'fnacl '||proname||' '||coalesce(proacl::text,'default') from pg_proc where pronamespace='public'::regnamespace
union all select 'trg '||tgrelid::regclass||' '||tgname||' '||tgtype from pg_trigger where not tgisinternal
union all select 'idx '||indexdef from pg_indexes where schemaname='public'
union all select 'grant '||table_name||' '||privilege_type from information_schema.role_table_grants where grantee='authenticated' and table_schema='public'
union all select 'colgrant '||table_name||'.'||column_name||' '||privilege_type from information_schema.column_privileges where grantee='authenticated' and table_schema='public'
union all select 'bucket '||id||' '||public from storage.buckets`;
{
  const migrations = fs.readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort().map((f) => `../migrations/${f}`);
  const fromMigrations = new Set((await (await boot(migrations)).query(CATALOG)).rows.map((r) => r.x));
  const fromSchema = new Set((await db.query(CATALOG)).rows.map((r) => r.x));
  const diff = [...[...fromSchema].filter((x) => !fromMigrations.has(x)).map((x) => `schema.sql only: ${x}`), ...[...fromMigrations].filter((x) => !fromSchema.has(x)).map((x) => `migrations only: ${x}`)];
  if (diff.length) {
    console.log('XXXX schema.sql differs from migrations:\n' + diff.join('\n'));
    process.exit(1);
  }
  console.log(`PASS schema.sql matches ${migrations.length} migrations (${fromSchema.size} catalog entries)`);
}
const A='00000000-0000-4000-8000-00000000000a', B='00000000-0000-4000-8000-00000000000b', C='00000000-0000-4000-8000-00000000000c';
await db.exec(`insert into auth.users values ('${A}','a@x'),('${B}','b@x'),('${C}','c@x');
insert into profiles(id,email,name) values ('${A}','a@x','A'),('${B}','b@x','B'),('${C}','c@x','C');`);
let bad = 0;
const as = async (u, label, q, expect) => {
  let ok, out = '';
  try { await db.exec(`reset role; select set_config('request.jwt.sub','${u}',false); set role authenticated;`); const r = await db.query(q); ok = true; out = JSON.stringify(r.rows).slice(0,160); }
  catch (e) { ok = false; out = e.message; }
  await db.exec('reset role');
  const pass = typeof expect === 'function' ? ok && expect(out) : ok === expect;
  if (!pass) bad++;
  console.log(pass ? 'PASS' : 'XXXX', `${label} [expected ${typeof expect === 'function' ? 'check' : expect ? 'OK' : 'REJECT'}] ->`, out);
};
const G='10000000-0000-4000-8000-000000000001', E='20000000-0000-4000-8000-000000000001', E2='20000000-0000-4000-8000-000000000002', E3='20000000-0000-4000-8000-000000000003', S='30000000-0000-4000-8000-000000000001', CM='40000000-0000-4000-8000-000000000001';
const grp = `insert into groups(id,name,emoji,color,currency,simplify_debts,created_at) values ('${G}','Trip','x','#000','NPR',true,now()) on conflict (id) do update set name=excluded.name, simplify_debts=excluded.simplify_debts`;
const ej = (id, gid, desc='Dinner', amt=1000) => `'${JSON.stringify({id, group_id: gid, description: desc, category:'food', amount: amt, currency:'NPR', original_amount: amt, original_currency:'NPR', exchange_rate:1, split_mode:'equal', split_inputs:[], date:new Date().toISOString(), notes:'', receipt_url:null, recurring:'none', last_recurred_at:null, deleted_at:null})}'::jsonb`;
const sh = (arr) => `'${JSON.stringify(arr.map(([user_id, amount]) => ({user_id, amount})))}'::jsonb`;
const save = (id, gid, payers, splits, desc, amt) => `select save_expense(${ej(id,gid,desc,amt)}, ${sh(payers)}, ${sh(splits)})`;

await as(A,'F1 A creates group (upsert)', grp, true);
await as(A,'F1 A adds members A,B (upsert do nothing)', `insert into group_members(group_id,user_id) values ('${G}','${A}'),('${G}','${B}') on conflict (group_id,user_id) do nothing`, true);
await as(A,'F1 A re-pushes members', `insert into group_members(group_id,user_id) values ('${G}','${A}'),('${G}','${B}') on conflict (group_id,user_id) do nothing`, true);
await as(B,'B (member) updates group via upsert', grp, true);
await as(A,'F1 A creates group expense', save(E,G,[[A,1000]],[[A,500],[B,500]]), true);
await as(A,'F1 A creates non-group expense with B', save(E2,null,[[A,1000]],[[A,400],[B,600]]), true);
await as(B,'B (member) edits A group expense', save(E,G,[[B,1000]],[[A,500],[B,500]],'Dinner edited'), true);
await as(A,'  created_by still A after B edit', `select created_by from expenses where id='${E}'`, (o) => o.includes(A));
await as(B,'B (participant) edits non-group expense', save(E2,null,[[A,1000]],[[A,500],[B,500]],'Edited'), true);
await as(A,'F4 server rejects outsider C in group split', save(E,G,[[A,1000]],[[A,500],[C,500]]), false);
await as(A,'server rejects splits not summing to amount', save(E,G,[[A,1000]],[[A,500],[B,400]]), false);
await as(A,'A comment', `insert into expense_comments(id,expense_id,user_id,text,created_at) values ('${CM}','${E}','${A}','hi',now()) on conflict (id) do nothing`, true);
await as(B,'F2a B pushes only own comment', `insert into expense_comments(id,expense_id,user_id,text) values (gen_random_uuid(),'${E}','${B}','yo') on conflict (id) do nothing`, true);
const st = `insert into settlements(id,group_id,from_id,to_id,amount,currency,method,date) values ('${S}','${G}','${B}','${A}',500,'NPR','Cash',now()) on conflict (id) do nothing`;
await as(B,'F2b B settlement first push', st, true);
await as(B,'F2b B settlement re-push', st, true);
await as(B,'settlement cannot be edited', `update settlements set amount=1 where id='${S}'`, false);
await as(C,'F3c C profile select returns only C', `select email from profiles`, (o) => o === '[{"email":"c@x"}]');
await as(B,'B sees A and B (share a group), not C', `select email from profiles order by email`, (o) => o === '[{"email":"a@x"},{"email":"b@x"}]');
await as(C,'C exact-email lookup finds A', `select email from find_profile_by_email('A@X')`, (o) => o.includes('a@x'));
await as(C,'C creates own non-group expense', save(E3,null,[[C,99999]],[[C,99999]],'spam',99999), true);
await as(C,'F3a C moves it into foreign group (direct update)', `update expenses set group_id='${G}' where id='${E3}'`, false);
await as(C,'F3a C moves it into foreign group (save_expense)', save(E3,G,[[C,99999]],[[A,99999]],'spam',99999), false);
await as(C,'C cannot write splits directly', `insert into expense_splits values ('${E3}','${A}',99999)`, false);
await as(C,'C cannot save into foreign group as new expense', save('20000000-0000-4000-8000-000000000009',G,[[C,10]],[[A,10]],'x',10), false);
await as(A,'A group expenses contain no spam', `select description from expenses where group_id='${G}'`, (o) => !o.includes('spam'));
await as(B,'F3b B forges created_by on direct insert', `insert into expenses(description,amount,currency,original_amount,original_currency,split_mode,created_by,group_id) values ('forged',1,'NPR',1,'NPR','equal','${A}','${G}')`, false);
await as(B,'F7 B logs group activity', `insert into activity(group_id,expense_id,type,text) values ('${G}','${E}','expense_updated','@{${B}} updated')`, true);
await as(A,'F7 A sees B activity', `select text from activity`, (o) => o.includes('updated'));
await as(C,'F7 C cannot see it', `select text from activity`, (o) => o === '[]');
await as(B,'F7 B cannot forge activity as A', `insert into activity(user_id,type,text) values ('${A}','reminder','x')`, false);
const st2 = (id, gid, from, to, status = 'pending') => `insert into settlements(id,group_id,from_id,to_id,amount,currency,method,status) values ('${id}',${gid ? `'${gid}'` : 'null'},'${from}','${to}',99999900,'NPR','Cash','${status}') on conflict (id) do nothing`;
await as(C,'N1 outsider C settles into foreign group (A paid C)', st2('30000000-0000-4000-8000-0000000000c1',G,A,C), false);
await as(C,'N1 outsider C settles into foreign group (C paid A)', st2('30000000-0000-4000-8000-0000000000c2',G,C,A), false);
await as(B,'N1 member B settles between non-member C and A in G', st2('30000000-0000-4000-8000-0000000000c3',G,C,A), false);
await as(B,'N1 member B (recipient) records A paid B in G as confirmed', st2('30000000-0000-4000-8000-0000000000b1',G,A,B,'confirmed'), true);
await as(C,'N1 C non-group settlement with A (C is a party)', st2('30000000-0000-4000-8000-0000000000c4',null,C,A), true);
await as(C,'N1 C non-group settlement between A and B (not a party)', st2('30000000-0000-4000-8000-0000000000c5',null,A,B), false);
await as(A,'N1 A sees no outsider settlements in G', `select from_id,to_id from settlements where group_id='${G}'`, (o) => !o.includes(C));
await as(C,'N2 outsider C logs activity into foreign group', `insert into activity(group_id,type,text) values ('${G}','reminder','spam')`, false);
await as(C,'N2 outsider C logs activity on foreign expense', `insert into activity(expense_id,type,text) values ('${E}','comment_added','spam2')`, false);
await as(C,'N2 C logs own ungrouped activity', `insert into activity(type,text) values ('reminder','mine')`, true);
await as(B,'N3 direct UPDATE of expense amount denied', `update expenses set amount=5 where id='${E}'`, false);
await as(B,'N3 direct INSERT into expenses denied', `insert into expenses(description,amount,currency,original_amount,original_currency,split_mode,created_by,group_id) values ('x',1,'NPR',1,'NPR','equal','${B}','${G}')`, false);
// Security regressions (2026-12 audit)
await as(B,'member B cannot take over A group (created_by)', `update groups set created_by='${B}' where id='${G}'`, false);
await as(B,'  so B cannot delete it', `delete from groups where id='${G}' returning id`, (o) => o === '[]');
await as(C,'C cannot create a non-group debt between A and B', save('20000000-0000-4000-8000-0000000000e1',null,[[A,5000]],[[B,5000]],'x',5000), false);
await as(C,'C cannot squat another email on own profile', `update profiles set email='squat@x' where id='${C}'`, false);
await as(C,'C can update own profile with own email', `update profiles set name='Cee' where id='${C}'`, true);
const ej2 = (patch) => `(${ej(E,G)} || '${JSON.stringify(patch)}'::jsonb)`;
await as(A,'negative original_amount rejected', `select save_expense(${ej2({ original_amount: -999 })}, ${sh([[A,1000]])}, ${sh([[A,500],[B,500]])})`, false);
await as(A,'negative exchange_rate rejected', `select save_expense(${ej2({ exchange_rate: -5 })}, ${sh([[A,1000]])}, ${sh([[A,500],[B,500]])})`, false);
await as(A,'A soft-deletes E', `select save_expense(${ej2({ deleted_at: new Date().toISOString() })}, ${sh([[A,1000]])}, ${sh([[A,500],[B,500]])})`, true);
await as(B,'B stale edit of E (deleted_at null)', save(E,G,[[B,1200]],[[A,600],[B,600]],'Stale',1200), true);
await as(A,'  E stays deleted', `select deleted_at from expenses where id='${E}'`, (o) => !o.includes('null'));

// ---------- Batch A: guests ----------
const GH='50000000-0000-4000-8000-000000000001', GX='50000000-0000-4000-8000-000000000002', GC='50000000-0000-4000-8000-00000000000c';
const guest = (id, name='Hari') => `insert into guest_profiles(id,display_name,note) values ('${id}','${name}','cousin') on conflict (id) do update set display_name=excluded.display_name, note=excluded.note`;
const shp = (arr) => `'${JSON.stringify(arr.map(([id, amount, kind]) => (kind === 'g' ? { guest_id: id, amount } : { user_id: id, amount })))}'::jsonb`;
const saveP = (id, gid, payers, splits, amt=1000) => `select save_expense(${ej(id,gid,'Guesty',amt)}, ${shp(payers)}, ${shp(splits)})`;
await as(A,'G1 A creates guest Hari (upsert)', guest(GH), true);
await as(A,'G1 A re-pushes guest (upsert)', guest(GH), true);
await as(A,'G1 A creates a second, same-named guest (never merged)', guest(GX), true);
await as(A,'G1 both same-named guests exist separately', `select id from guest_profiles where display_name='Hari'`, (o) => o.includes(GH) && o.includes(GX));
await as(B,'G1 B cannot forge a guest as A', `insert into guest_profiles(display_name,created_by) values ('x','${A}')`, false);
await as(B,'G2 B cannot see A guest before sharing anything', `select id from guest_profiles`, (o) => o === '[]');
await as(C,'C creates own guest', guest(GC, 'Cee guest'), true);
await as(A,'G2 A adds guest Hari to group G', `insert into group_members(group_id,guest_id) values ('${G}','${GH}') on conflict (group_id,guest_id) do nothing`, true);
await as(A,'G2 member row must not name both a user and a guest', `insert into group_members(group_id,user_id,guest_id) values ('${G}','${C}','${GX}')`, false);
await as(B,'G2 B (member of G) now sees Hari, not the other Hari', `select id from guest_profiles`, (o) => o.includes(GH) && !o.includes(GX));
await as(C,'G2 C sees only own guest', `select id from guest_profiles`, (o) => o.includes(GC) && !o.includes(GH));
await as(C,'G2 C cannot add A guest to G (not a member, cannot see guest)', `insert into group_members(group_id,guest_id) values ('${G}','${GX}')`, false);
await as(B,'G2 B cannot add A unseen guest GX to G', `insert into group_members(group_id,guest_id) values ('${G}','${GX}')`, false);
await as(B,'G2 B cannot set A guest linked_profile_id directly', `update guest_profiles set linked_profile_id='${B}' where id='${GH}' returning id`, (o) => o === '[]');
await as(A,'G2 A cannot set linked_profile_id directly either', `update guest_profiles set linked_profile_id='${A}' where id='${GH}'`, false);
const EG='20000000-0000-4000-8000-0000000000a1', EG2='20000000-0000-4000-8000-0000000000a2';
await as(A,'G3 group expense paid by guest, split A/B/guest', saveP(EG,G,[[GH,900,'g']],[[A,300],[B,300],[GH,300,'g']],900), true);
await as(B,'  B reads guest payer/split rows', `select guest_id, amount from expense_splits where expense_id='${EG}' and guest_id is not null`, (o) => o.includes(GH));
await as(A,'G3 guest not in group rejected', saveP(EG,G,[[A,900]],[[A,450],[GX,450,'g']],900), false);
await as(A,'G3 participant with both ids rejected', `select save_expense(${ej(EG,G,'x',900)}, '[{"user_id":"${A}","guest_id":"${GH}","amount":900}]'::jsonb, ${shp([[A,900]])})`, false);
await as(A,'G3 non-group expense with own guest', saveP(EG2,null,[[A,1000]],[[A,500],[GX,500,'g']]), true);
await as(C,'G3 C cannot use A guest in own non-group expense', saveP('20000000-0000-4000-8000-0000000000a3',null,[[C,1000]],[[C,500],[GX,500,'g']]), false);
await as(B,'G3 B does not see A-only non-group guest expense', `select id from expenses where id='${EG2}'`, (o) => o === '[]');

// ---------- Batch A: settlement confirmation ----------
const SP='30000000-0000-4000-8000-0000000000d1', SQ='30000000-0000-4000-8000-0000000000d2';
const stx = (id, cols, vals) => `insert into settlements(id,group_id,amount,currency,method,${cols}) values ('${id}','${G}',500,'NPR','Cash',${vals}) on conflict (id) do nothing`;
await as(B,'S1 B (debtor) marks paid to A as confirmed: rejected', stx(SP,'from_id,to_id,status',`'${B}','${A}','confirmed'`), false);
await as(B,'S1 B (debtor) marks paid to A as rejected: rejected', stx(SP,'from_id,to_id,status',`'${B}','${A}','rejected'`), false);
await as(B,'S1 B (debtor) marks paid to A -> pending', stx(SP,'from_id,to_id,status,note',`'${B}','${A}','pending','eSewa ref 123'`), true);
await as(B,'S1 B re-push is a no-op', stx(SP,'from_id,to_id,status,note',`'${B}','${A}','pending','eSewa ref 123'`), true);
await as(A,'S1 A got a settlement_reported notification', `select type, message from notifications where settlement_id='${SP}'`, (o) => o.includes('settlement_reported') && o.includes('5.00 NPR'));
await as(B,'S1 B (actor) got no notification for own report', `select id from notifications where settlement_id='${SP}'`, (o) => o === '[]');
await as(B,'S2 B cannot confirm own payment', `select respond_settlement('${SP}', true)`, false);
await as(C,'S2 outsider C cannot confirm', `select respond_settlement('${SP}', true)`, false);
await as(B,'S2 B cannot flip status directly', `update settlements set status='confirmed' where id='${SP}'`, false);
await as(A,'S2 recipient A confirms', `select respond_settlement('${SP}', true)`, true);
await as(A,'S2 confirm retry is idempotent', `select respond_settlement('${SP}', true)`, true);
await as(A,'S2 status confirmed with timestamp', `select status, confirmed_at is not null as stamped from settlements where id='${SP}'`, (o) => o.includes('"confirmed"') && o.includes('"stamped":true'));
await as(A,'S2 cannot reject an already confirmed payment', `select respond_settlement('${SP}', false)`, false);
await as(B,'S2 B got settlement_confirmed notification', `select type from notifications where settlement_id='${SP}'`, (o) => o.includes('settlement_confirmed'));
await as(B,'S3 B reports another payment', stx(SQ,'from_id,to_id',`'${B}','${A}'`), true);
await as(A,'S3 A rejects it', `select respond_settlement('${SQ}', false)`, true);
await as(B,'S3 B sees rejected + notification', `select s.status, n.type from settlements s join notifications n on n.settlement_id = s.id where s.id='${SQ}'`, (o) => o.includes('rejected') && o.includes('settlement_rejected'));
await as(B,'S3 B cannot delete A-confirmed payment B recorded', `delete from settlements where id='${SP}' returning id`, (o) => o === '[]');
await as(A,'S4 recipient A records guest paid A as confirmed', stx('30000000-0000-4000-8000-0000000000d3','from_guest_id,to_id,status',`'${GH}','${A}','confirmed'`), true);
await as(A,'S4 A pays guest: confirmed directly (guest cannot confirm)', stx('30000000-0000-4000-8000-0000000000d4','from_id,to_guest_id,status',`'${A}','${GH}','confirmed'`), true);
await as(A,'S4 pending payment to a guest rejected (nobody could confirm it)', stx('30000000-0000-4000-8000-0000000000d5','from_id,to_guest_id,status',`'${A}','${GH}','pending'`), false);
await as(B,'S4 B pays guest not in group rejected', stx('30000000-0000-4000-8000-0000000000d6','from_id,to_guest_id,status',`'${B}','${GX}','confirmed'`), false);
await as(A,'S5 A records "B paid guest Hari" (confirmed)', stx('30000000-0000-4000-8000-0000000000d8','from_id,to_guest_id,status',`'${B}','${GH}','confirmed'`), true);
await as(B,'S5 B is told A recorded it, not the guest', `select message from notifications where settlement_id='30000000-0000-4000-8000-0000000000d8'`, (o) => o.includes('A recorded your payment of 5.00 NPR to Hari.'));
await as(A,'S4 party with both ids rejected', stx('30000000-0000-4000-8000-0000000000d7','from_id,from_guest_id,to_id,status',`'${B}','${GH}','${A}','confirmed'`), false);

// ---------- Batch A: notifications ----------
await as(C,'N C sees no notifications of others', `select id from notifications`, (o) => o === '[]');
await as(B,'N B cannot insert notifications', `insert into notifications(user_id,type,title) values ('${A}','x','spam')`, false);
await as(B,'N B cannot rewrite own notification text', `update notifications set title='x' where user_id='${B}'`, false);
await as(B,'N B marks own notifications read', `update notifications set read_at=now() where user_id='${B}' returning id`, (o) => o !== '[]');
await as(B,'N B cannot mark A notifications read', `update notifications set read_at=now() where user_id='${A}' returning id`, (o) => o === '[]');

// ---------- Batch A: payment profiles + payment-qr storage ----------
await as(A,'P1 A creates own payment profile', `insert into payment_profiles(user_id,provider_name,account_display_name,qr_path) values ('${A}','eSewa','A Shrestha','${A}/qr.jpg')`, true);
await as(B,'P1 B cannot create a profile for A', `insert into payment_profiles(user_id,provider_name) values ('${A}','Khalti')`, false);
await as(B,'P1 B qr_path outside own folder rejected', `insert into payment_profiles(user_id,provider_name,qr_path) values ('${B}','Khalti','${A}/qr.jpg')`, false);
await as(B,'P1 B (shares group) reads A payment profile', `select provider_name from payment_profiles`, (o) => o.includes('eSewa'));
await as(C,'P1 C (has a settlement with A, so counts as a friend) reads it', `select provider_name from payment_profiles`, (o) => o.includes('eSewa'));
await as(B,'P1 B cannot update A profile', `update payment_profiles set provider_name='x' where user_id='${A}' returning id`, (o) => o === '[]');
await as(A,'Q1 A uploads own QR', `insert into storage.objects(bucket_id,name) values ('payment-qr','${A}/qr.jpg')`, true);
await as(A,'Q1 A replaces own QR', `update storage.objects set owner=owner where bucket_id='payment-qr' and name='${A}/qr.jpg' returning id`, (o) => o !== '[]');
await as(B,'Q1 B cannot upload into A folder', `insert into storage.objects(bucket_id,name) values ('payment-qr','${A}/evil.jpg')`, false);
await as(B,'Q1 B cannot replace A QR', `update storage.objects set name='${A}/qr.jpg' where bucket_id='payment-qr' returning id`, (o) => o === '[]');
await as(B,'Q1 B cannot delete A QR', `delete from storage.objects where bucket_id='payment-qr' returning id`, (o) => o === '[]');
await as(B,'Q1 B (shares group) can read A QR', `select name from storage.objects where bucket_id='payment-qr'`, (o) => o.includes(`${A}/qr.jpg`));
const D='00000000-0000-4000-8000-00000000000d';
await db.exec(`insert into auth.users values ('${D}','d@x'); insert into profiles(id,email,name) values ('${D}','d@x','D');`);
await as(D,'Q1 stranger D cannot read A QR', `select name from storage.objects where bucket_id='payment-qr'`, (o) => o === '[]');
await as(D,'P1 stranger D cannot read A payment profile', `select id from payment_profiles`, (o) => o === '[]');
await as(D,'F2 stranger D cannot look up names via participant_name()', `select participant_name('${A}', null)`, false);
await as(D,'F2 stranger D cannot probe G membership via is_participant_of()', `select is_participant_of('${G}','${A}',null) x`, (o) => o === '[{"x":false}]');
await as(B,'F2 member B still can', `select is_participant_of('${G}','${A}',null) x`, (o) => o === '[{"x":true}]');
await as(B,'Q1 B uploads own QR', `insert into storage.objects(bucket_id,name) values ('payment-qr','${B}/qr.jpg')`, true);
await as(A,'Q1 A deletes own QR', `delete from storage.objects where bucket_id='payment-qr' and name='${A}/qr.jpg' returning id`, (o) => o !== '[]');

// ---------- Batch B: item-based split receipts ----------
const EI='20000000-0000-4000-8000-0000000000f1';
const itemsExpense = (mode='items', id=EI) => `select save_expense((${ej(id,G,'Itemised',1000)} || '{"split_mode":"${mode}"}'::jsonb), ${shp([[A,1000]])}, ${shp([[A,500],[B,300],[GH,200,'g']])})`;
const rc = (patch = {}, items = null) => `'${JSON.stringify({ merchant: 'Bhojan Griha', subtotal: 900, tax: 100, service_charge: 0, discount: 0, total: 1000, allocation: 'proportional', ...patch,
  items: items ?? [{ name: 'Momo', quantity: 2, unit_price: 300, total_price: 600, assignees: [{ user_id: A, portion: 1 }, { user_id: B, portion: 1 }] },
                   { name: 'Tea', quantity: 1, unit_price: 300, total_price: 300, assignees: [{ guest_id: GH, portion: 1 }] }] })}'::jsonb`;
const saveR = (patch, items, id=EI) => `select save_expense_receipt('${id}', ${rc(patch, items)})`;
await as(A,'R1 A saves an items-mode group expense', itemsExpense(), true);
await as(A,'R1 A saves its itemised receipt (guest assignee ok)', saveR(), true);
await as(A,'R1 re-save replaces it (no duplicates)', saveR(), true);
await as(B,'R1 member B reads the items and assignments', `select (select count(*) from receipt_items where receipt_id='${EI}') i, (select count(*) from receipt_item_assignments) a`, (o) => o === '[{"i":2,"a":3}]');
await as(C,'R1 outsider C sees no receipt, items or assignments', `select (select count(*) from expense_receipts) r, (select count(*) from receipt_items) i, (select count(*) from receipt_item_assignments) a`, (o) => o === '[{"r":0,"i":0,"a":0}]');
await as(C,'R1 outsider C cannot write a receipt for it', saveR(), false);
await as(B,'R1 B cannot insert receipt items directly', `insert into receipt_items(receipt_id,position,name,unit_price,total_price) values ('${EI}',9,'x',1,1)`, false);
await as(B,'R1 B cannot edit an assignment directly', `update receipt_item_assignments set portion=9 returning item_id`, false);
await as(A,'R1 receipt total must equal the expense amount', saveR({ total: 999, tax: 99 }), false);
await as(A,'R1 items must add up to the subtotal', saveR({ subtotal: 800, tax: 200 }), false);
await as(A,'R1 subtotal + extras must equal total', saveR({ tax: 50 }), false);
await as(A,'R1 outsider C as an assignee rejected', saveR({}, [{ name: 'X', unit_price: 900, total_price: 900, assignees: [{ user_id: C }] }]), false);
await as(A,'R1 assignee with both ids rejected', saveR({}, [{ name: 'X', unit_price: 900, total_price: 900, assignees: [{ user_id: A, guest_id: GH }] }]), false);
await as(A,'R1 negative price rejected', saveR({ subtotal: 900 }, [{ name: 'X', unit_price: 1000, total_price: 1000, assignees: [{ user_id: A }] }, { name: 'Y', unit_price: -100, total_price: -100, assignees: [{ user_id: B }] }]), false);
await as(A,'R1 receipt on a non-item expense rejected', `select save_expense_receipt('${E2}', ${rc()})`, false);
await as(A,'R1 receipt still intact after the rejected writes', `select (select count(*) from receipt_items where receipt_id='${EI}') i`, (o) => o === '[{"i":2}]');
// R3: a recurring occurrence copies its template's item ids; the second receipt must still save (fresh ids server-side)
const EI2='20000000-0000-4000-8000-0000000000f2', IT1='20000000-0000-4000-8000-0000000000a1', IT2='20000000-0000-4000-8000-0000000000a2';
const idItems = [{ id: IT1, name: 'Rent', unit_price: 600, total_price: 600, assignees: [{ user_id: A }] }, { id: IT2, name: 'Wifi', unit_price: 300, total_price: 300, assignees: [{ user_id: B }] }];
await as(A,'R3 first receipt keeps its client item ids', `select save_expense_receipt('${EI}', ${rc({}, idItems)})`, true);
await as(A,'R3 setup: a second items expense', itemsExpense('items', EI2), true);
await as(A,'R3 second receipt reusing the same item ids still saves', saveR({}, idItems, EI2), true);
await as(A,'R3 a repeated id inside one receipt also saves', saveR({}, [idItems[0], { ...idItems[1], id: IT1 }], EI2), true);
await as(A,'R3 both receipts intact; the first keeps its ids', `select (select count(*) from receipt_items where receipt_id='${EI}' and id in ('${IT1}','${IT2}')) a, (select count(*) from receipt_items where receipt_id='${EI2}') b`, (o) => o === '[{"a":2,"b":2}]');
await as(A,'R3 restore the original receipt', saveR(), true);

// ---------- Batch B: assistant session log (own rows only) ----------
await as(A,'AI the assistant log table is gone', `select to_regclass('public.ai_expense_sessions') t`, (o) => o === '[{"t":null}]');

// ---------- Batch A: link a guest to an account ----------
await as(B,'L1 B cannot link A guest', `select link_guest('${GH}','${B}')`, false);
await as(A,'L1 A links Hari to D (explicit, atomic)', `select link_guest('${GH}','${D}')`, true);
await as(A,'L1 guest rows moved: D member of G, D in split, no guest rows left', `select (select count(*) from group_members where group_id='${G}' and user_id='${D}') m, (select count(*) from expense_splits where expense_id='${EG}' and user_id='${D}') s, (select count(*) from expense_payers where guest_id='${GH}') + (select count(*) from expense_splits where guest_id='${GH}') + (select count(*) from group_members where guest_id='${GH}') + (select count(*) from settlements where '${GH}' in (from_guest_id,to_guest_id)) g`, (o) => o === '[{"m":1,"s":1,"g":0}]');
await as(D,'L1 payment A recorded to the guest is now pending for D (D never confirmed it)', `select status, confirmed_at from settlements where id='30000000-0000-4000-8000-0000000000d4'`, (o) => o === `[{"status":"pending","confirmed_at":null}]`);
await as(D,'L1 D is notified to confirm it', `select type from notifications where settlement_id='30000000-0000-4000-8000-0000000000d4'`, (o) => o.includes('settlement_reported'));
await as(D,'L1 no confirmed payment to D exists that D did not record', `select count(*) n from settlements where to_id='${D}' and status='confirmed' and created_by<>'${D}'`, (o) => o === '[{"n":0}]');
await as(A,'L1 A (debtor) still cannot confirm it', `select respond_settlement('30000000-0000-4000-8000-0000000000d4', true)`, false);
await as(D,'L1 D confirms it', `select respond_settlement('30000000-0000-4000-8000-0000000000d4', true)`, true);
await as(A,'L1 expense totals unchanged after link', `select sum(amount) from expense_splits where expense_id='${EG}'`, (o) => o.includes('900'));
await as(A,'L1 guest marked linked', `select linked_profile_id from guest_profiles where id='${GH}'`, (o) => o.includes(D));
await as(A,'L1 cannot link twice', `select link_guest('${GH}','${A}')`, false);
await as(A,'L1 linked guest cannot be used in new expenses', saveP(EG,G,[[A,900]],[[A,450],[GH,450,'g']],900), false);
await as(A,'L2 A links GX to A where both are in one expense: shares merge', `select link_guest('${GX}','${A}')`, true);
await as(A,'L2 merged split row is the sum', `select amount from expense_splits where expense_id='${EG2}' and user_id='${A}'`, (o) => o.includes('1000'));
await as(A,'R2 guest item assignment moved to D on link', `select (select count(*) from receipt_item_assignments where guest_id='${GH}') g, (select count(*) from receipt_item_assignments where user_id='${D}') d`, (o) => o === '[{"g":0,"d":1}]');
await as(A,'R2 switching the expense to equal drops its receipt', `select save_expense((${ej(EI,G,'Itemised',1000)} || '{"split_mode":"equal"}'::jsonb), ${shp([[A,1000]])}, ${shp([[A,500],[B,300],[D,200]])})`, true);
await as(A,'R2 receipt, items and assignments are gone', `select (select count(*) from expense_receipts where expense_id='${EI}') r, (select count(*) from receipt_items where receipt_id='${EI}') i`, (o) => o === '[{"r":0,"i":0}]');
// ---------- Batch C: members added/removed, expense notifications, preferences, profile + avatars ----------
const G2='10000000-0000-4000-8000-0000000000c2', EC='20000000-0000-4000-8000-0000000000c1', X='00000000-0000-4000-8000-0000000000ee';
await db.exec(`insert into auth.users values ('${X}','x@x'); insert into profiles(id,email,name) values ('${X}','x@x','X');`);
await as(A,'M1 A creates G2', `insert into groups(id,name,currency) values ('${G2}','Flat','NPR')`, true);
await as(A,'M1 A adds A, B, C', `insert into group_members(group_id,user_id) values ('${G2}','${A}'),('${G2}','${B}'),('${G2}','${C}') on conflict (group_id,user_id) do nothing`, true);
await as(B,'M1 B is notified of being added', `select type, message from notifications where type='member_added' and group_id='${G2}'`, (o) => o.includes('A added you to') && o.includes('Flat'));
await as(A,'M1 A (the actor) gets no member notification', `select id from notifications where type like 'member%'`, (o) => o === '[]');
await as(A,'M2 A adds expense in G2 (A paid, A/B split)', save(EC,G2,[[A,1000]],[[A,500],[B,500]],'Gas bill',1000), true);
await as(A,'M2 A logs the activity', `insert into activity(group_id,expense_id,type,text) values ('${G2}','${EC}','expense_created','client text is ignored')`, true);
await as(B,'M2 B is notified with a server-built message', `select title, message from notifications where expense_id='${EC}'`, (o) => o.includes('New expense') && o.includes('Gas bill') && o.includes('10.00 NPR') && !o.includes('client text'));
await as(C,'M2 C (in the group, not in the expense) is not notified', `select id from notifications where expense_id='${EC}'`, (o) => o === '[]');
await as(A,'M2 actor A is not notified', `select id from notifications where expense_id='${EC}'`, (o) => o === '[]');
await as(B,'M2 re-pushed activity (on conflict do nothing) notifies once', `select count(*) n from notifications where expense_id='${EC}'`, (o) => o === '[{"n":1}]');
await as(X,'M3 outsider cannot read member balances', `select member_balance('${G2}','${B}',null) x`, (o) => o === '[{"x":null}]');
await as(A,'M3 member balance of B is -500', `select member_balance('${G2}','${B}',null) x`, (o) => o === '[{"x":-500}]');
await as(B,'M3 B (not the creator) cannot remove C', `delete from group_members where group_id='${G2}' and user_id='${C}' returning user_id`, (o) => o === '[]');
await as(A,'M3 A cannot remove B while B owes money', `delete from group_members where group_id='${G2}' and user_id='${B}' returning user_id`, (o) => o === '[]');
await as(A,'M3 A removes C (balance zero)', `delete from group_members where group_id='${G2}' and user_id='${C}' returning user_id`, (o) => o.includes(C));
await as(C,'M3 C is notified of the removal', `select type from notifications where type='member_removed'`, (o) => o.includes('member_removed'));
await as(C,'M3 C no longer sees G2', `select id from groups where id='${G2}'`, (o) => o === '[]');
await as(B,'P2 B mutes expense notifications', `update profiles set notification_prefs='{"expenses":false}' where id='${B}' returning id`, (o) => o.includes(B));
await as(A,'P2 A edits the expense and logs it', `insert into activity(group_id,expense_id,type,text) values ('${G2}','${EC}','expense_updated','x')`, true);
await as(B,'P2 muted kind is not stored for B', `select id from notifications where type='expense_updated'`, (o) => o === '[]');
await as(B,'P2 notification_prefs must be an object', `update profiles set notification_prefs='[]' where id='${B}'`, false);
await as(B,'P3 B renames self and sets an avatar in own folder', `update profiles set name='Bee', avatar_path='${B}/avatar.jpg', default_currency='USD' where id='${B}' returning name`, (o) => o.includes('Bee'));
await as(B,'P3 empty name rejected', `update profiles set name='  ' where id='${B}'`, false);
await as(B,'P3 avatar_path in another folder rejected', `update profiles set avatar_path='${A}/avatar.jpg' where id='${B}'`, false);
await as(B,'P3 B cannot edit A profile', `update profiles set name='hacked' where id='${A}' returning id`, (o) => o === '[]');
await as(A,'AV A uploads own avatar', `insert into storage.objects(bucket_id,name) values ('avatars','${A}/avatar.jpg')`, true);
await as(A,'AV A replaces own avatar', `update storage.objects set owner=owner where bucket_id='avatars' and name='${A}/avatar.jpg' returning id`, (o) => o !== '[]');
await as(B,'AV B cannot upload into A folder', `insert into storage.objects(bucket_id,name) values ('avatars','${A}/evil.jpg')`, false);
await as(B,'AV B cannot overwrite A avatar', `update storage.objects set name='${A}/avatar.jpg' where bucket_id='avatars' returning id`, (o) => o === '[]');
await as(B,'AV B cannot delete A avatar', `delete from storage.objects where bucket_id='avatars' returning id`, (o) => o === '[]');
await as(B,'AV B (shares a group) can read A avatar', `select name from storage.objects where bucket_id='avatars'`, (o) => o.includes(`${A}/avatar.jpg`));
await as(X,'AV stranger X cannot read A avatar', `select name from storage.objects where bucket_id='avatars'`, (o) => o === '[]');
await as(A,'AV A deletes own avatar', `delete from storage.objects where bucket_id='avatars' and name='${A}/avatar.jpg' returning id`, (o) => o !== '[]');
await as(B,'M4 B can still leave G2 themselves', `delete from group_members where group_id='${G2}' and user_id='${B}' returning user_id`, (o) => o.includes(B));
await as(B,'M4 leaving yourself notifies nobody', `select count(*) n from notifications where type='member_removed' and user_id='${B}'`, (o) => o === '[{"n":0}]');
// ---------- Batch C review: removed members don't freeze old expenses; recurring blocks removal; no notification spam ----------
const G3='10000000-0000-4000-8000-0000000000c3', E5='20000000-0000-4000-8000-0000000000c5', E6='20000000-0000-4000-8000-0000000000c6', E7='20000000-0000-4000-8000-0000000000c7', ER='20000000-0000-4000-8000-0000000000c8', E8='20000000-0000-4000-8000-0000000000c9';
const del = (id, gid, payers, splits) => `select save_expense((${ej(id,gid)} || jsonb_build_object('deleted_at', now())), ${sh(payers)}, ${sh(splits)})`;
await as(A,'RM setup: A creates G3', `insert into groups(id,name,currency) values ('${G3}','Club','NPR')`, true);
await as(A,'RM setup: A adds A, C', `insert into group_members(group_id,user_id) values ('${G3}','${A}'),('${G3}','${C}')`, true);
await as(A,'RM setup: A paid for A+C', save(E5,G3,[[A,1000]],[[A,500],[C,500]]), true);
await as(C,'RM setup: C paid for A+C (C nets to zero)', save(E6,G3,[[C,1000]],[[A,500],[C,500]]), true);
await as(A,'RM setup: A-only expense', save(E7,G3,[[A,1000]],[[A,1000]]), true);
await as(A,'N2 A logs expense_created for E5 three times (new ids)', `insert into activity(group_id,expense_id,type,text) values ('${G3}','${E5}','expense_created','x'),('${G3}','${E5}','expense_created','x'),('${G3}','${E5}','expense_created','x')`, true);
await as(C,'N2 C gets one notification, not one per row', `select count(*) n from notifications where expense_id='${E5}' and type='expense_created'`, (o) => o === '[{"n":1}]');
await as(A,'RC setup: monthly recurring expense with C (C pays own share)', `select save_expense((${ej(ER,G3)} || '{"recurring":"monthly"}'::jsonb), ${sh([[C,500],[A,500]])}, ${sh([[A,500],[C,500]])})`, true);
await as(A,'RC C balance is zero', `select member_balance('${G3}','${C}',null) x`, (o) => o === '[{"x":0}]');
await as(A,'RC A cannot remove C while C is on a live recurring expense', `delete from group_members where group_id='${G3}' and user_id='${C}' returning user_id`, (o) => o === '[]');
await as(A,'RC A stops the recurring expense (soft delete)', del(ER,G3,[[C,500],[A,500]],[[A,500],[C,500]]), true);
await as(A,'RM A removes C (zero balance, no recurring)', `delete from group_members where group_id='${G3}' and user_id='${C}' returning user_id`, (o) => o.includes(C));
await as(A,'RM (a) A edits an old expense that includes removed C', save(E5,G3,[[A,1000]],[[A,500],[C,500]],'Dinner renamed'), true);
await as(A,'RM (a) the edit stuck', `select description from expenses where id='${E5}'`, (o) => o.includes('Dinner renamed'));
await as(A,'RM (b) A soft-deletes an old expense that includes removed C', del(E6,G3,[[C,1000]],[[A,500],[C,500]]), true);
await as(A,'RM (b) deleted, payers/splits kept as stored', `select (select deleted_at is not null from expenses where id='${E6}') d, (select count(*) from expense_splits where expense_id='${E6}') n`, (o) => o === '[{"d":true,"n":2}]');
await as(A,'RM (c) removed C cannot be added to a new expense', save(E8,G3,[[A,1000]],[[A,500],[C,500]]), false);
await as(A,'RM (c) removed C cannot be added newly to an existing expense', save(E7,G3,[[A,1000]],[[A,500],[C,500]]), false);
await as(A,'RM (c) nor through a soft delete payload (stored rows kept)', del(E7,G3,[[A,1000]],[[A,500],[C,500]]), true);
await as(A,'RM (c) E7 still has only A', `select count(*) n from expense_splits where expense_id='${E7}' and user_id='${C}'`, (o) => o === '[{"n":0}]');
await as(C,'RM removed C cannot edit the group expense', save(E5,G3,[[A,1000]],[[A,500],[C,500]],'C edit'), false);
await as(C,'RM removed C cannot delete the group expense', del(E5,G3,[[A,1000]],[[A,500],[C,500]]), false);
// ---------- Integration review: items + removed member saves atomically; linking a guest moves manual extras ----------
const G4='10000000-0000-4000-8000-0000000000d4', EI4='20000000-0000-4000-8000-0000000000d4', EI5='20000000-0000-4000-8000-0000000000d5', EI6='20000000-0000-4000-8000-0000000000d6', EI7='20000000-0000-4000-8000-0000000000d7';
const GY='50000000-0000-4000-8000-0000000000d1', GW='50000000-0000-4000-8000-0000000000d2';
const J = (o) => `'${JSON.stringify(o)}'::jsonb`;
const item = (name, price, ...who) => ({ name, unit_price: price, total_price: price, assignees: who.map((w) => (w.startsWith('5') ? { guest_id: w } : { user_id: w })) });
const bill = (items, patch = {}) => ({ merchant: 'Cafe', subtotal: items.reduce((a, i) => a + i.total_price, 0), tax: 0, service_charge: 0, discount: 0, allocation: 'proportional', ...patch, items });
const saveItems = (id, desc, amt, payers, splits, receipt) => `select save_expense((${ej(id,G4,desc,amt)} || ${J({ split_mode: 'items', receipt: { total: amt, ...receipt } })}), ${shp(payers)}, ${shp(splits)})`;
await as(A,'IR setup: A creates G4', `insert into groups(id,name,currency) values ('${G4}','Cafe club','NPR')`, true);
await as(A,'IR setup: A adds A, B, C to G4', `insert into group_members(group_id,user_id) values ('${G4}','${A}'),('${G4}','${B}'),('${G4}','${C}')`, true);
await as(A,'IR setup: items expense with C as an assignee (C pays own share), receipt in the same call', saveItems(EI4,'Brunch',900,[[A,600],[C,300]],[[A,300],[B,300],[C,300]], bill([item('Momo',600,A,B), item('Tea',300,C)])), true);
await as(A,'IR setup: receipt written by save_expense', `select count(*) n from receipt_items where receipt_id='${EI4}'`, (o) => o === '[{"n":2}]');
await as(A,'IR setup: A removes C (zero balance)', `delete from group_members where group_id='${G4}' and user_id='${C}' returning user_id`, (o) => o.includes(C));
await as(A,'F1 A edits the items expense that keeps removed C as an assignee (one call)', saveItems(EI4,'Brunch renamed',900,[[A,600],[C,300]],[[A,300],[B,300],[C,300]], bill([item('Momo',600,A,B), item('Chai',300,C)])), true);
await as(A,'F1 the edit and the receipt both stuck', `select (select description from expenses where id='${EI4}') d, (select count(*) from receipt_items where receipt_id='${EI4}' and name='Chai') i`, (o) => o === '[{"d":"Brunch renamed","i":1}]');
await as(A,'F1 the separate receipt RPC also accepts C (already on the stored splits)', `select save_expense_receipt('${EI4}', ${J({ total: 900, ...bill([item('Momo',600,A,B), item('Lassi',300,C)]) })})`, true);
await as(A,'F1 receipt reflects that edit', `select count(*) n from receipt_items where receipt_id='${EI4}' and name='Lassi'`, (o) => o === '[{"n":1}]');
await as(A,'F1 setup: items expense with only A and B', saveItems(EI5,'Lunch',900,[[A,900]],[[A,600],[B,300]], bill([item('Rice',600,A), item('Dal',300,B)])), true);
await as(A,'F1 adding removed C as an assignee to an expense C is not on is rejected', `select save_expense_receipt('${EI5}', ${J({ total: 900, ...bill([item('Rice',600,A), item('Dal',300,C)]) })})`, false);
await as(A,'F1 a rejected receipt rolls back the whole save_expense call', saveItems(EI5,'Lunch hacked',900,[[A,900]],[[A,600],[B,300]], bill([item('Rice',600,A), item('Dal',300,C)])), false);
await as(A,'F1 expense and receipt unchanged after the rejected call', `select (select description from expenses where id='${EI5}') d, (select count(*) from receipt_item_assignments a join receipt_items i on i.id=a.item_id where i.receipt_id='${EI5}' and a.user_id='${C}') c`, (o) => o === '[{"d":"Lunch","c":0}]');
await as(A,'F2 setup: guest GY', guest(GY,'Yam'), true);
await as(A,'F2 setup: guest GW', guest(GW,'Wen'), true);
await as(A,'F2 setup: GY, GW join G4', `insert into group_members(group_id,guest_id) values ('${G4}','${GY}'),('${G4}','${GW}')`, true);
await as(A,'F2 setup: manual extras A 50 + GY 50', saveItems(EI6,'Dinner',1000,[[A,1000]],[[A,500],[GY,500,'g']], bill([item('Momo',900,A,GY)], { tax: 100, allocation: 'manual', manual_extras: [{ userId: A, amount: 50 }, { userId: GY, amount: 50 }] })), true);
await as(A,'F2 setup: manual extras B 30 + GW 70 (GW will link to B, who has an entry)', saveItems(EI7,'Snacks',1000,[[A,1000]],[[B,480],[GW,520,'g']], bill([item('Momo',900,B,GW)], { tax: 100, allocation: 'manual', manual_extras: [{ userId: B, amount: 30 }, { userId: GW, amount: 70 }] })), true);
await as(A,'F2 A links GY to D and GW to B', `select link_guest('${GY}','${D}'), link_guest('${GW}','${B}')`, true);
await as(A,'F2 GY entry moved to D, order and amounts kept', `select manual_extras m from expense_receipts where expense_id='${EI6}'`, (o) => o === JSON.stringify([{ m: [{ amount: 50, userId: A }, { amount: 50, userId: D }] }]));
await as(A,'F2 GW entry merged into B (30 + 70)', `select manual_extras m from expense_receipts where expense_id='${EI7}'`, (o) => o === JSON.stringify([{ m: [{ amount: 100, userId: B }] }]));
await as(A,'F2 no receipt still names a linked guest; extras still sum to tax + service - discount', `select (select count(*) from expense_receipts where manual_extras::text like '%${GY}%' or manual_extras::text like '%${GW}%') g, (select bool_and((select sum((x->>'amount')::bigint) from jsonb_array_elements(manual_extras) x) = tax + service_charge - discount) from expense_receipts where expense_id in ('${EI6}','${EI7}')) ok`, (o) => o === '[{"g":0,"ok":true}]');

// ---------- QA fixes ----------
const G9='10000000-0000-4000-8000-0000000000f9', G9E='10000000-0000-4000-8000-0000000000fe', E9='20000000-0000-4000-8000-0000000000f9', E9N='20000000-0000-4000-8000-0000000000fa';
await as(A,'QA setup: groups G9, G9E', `insert into groups(id,name,emoji,color,currency,simplify_debts,created_at) values ('${G9}','QA','x','#000','NPR',false,now()),('${G9E}','QA2','x','#000','NPR',false,now())`, true);
await as(A,'QA setup: G9 has A, B', `insert into group_members(group_id,user_id) values ('${G9}','${A}'),('${G9}','${B}'),('${G9E}','${A}')`, true);
await as(A,'QA setup: E9 B paid 1000, A 500 / B 500', save(E9,G9,[[B,1000]],[[A,500],[B,500]]), true);
await as(A,'QA receipts: upsert of a new expense photo (row not saved yet) is allowed', `insert into storage.objects(bucket_id,name) values ('receipts','${A}/${E9N}.jpg') on conflict (bucket_id,name) do update set owner=excluded.owner returning name`, (o) => o.includes(E9N));
await as(A,'QA receipts: upsert again (replace) is allowed', `insert into storage.objects(bucket_id,name) values ('receipts','${A}/${E9N}.jpg') on conflict (bucket_id,name) do update set owner=excluded.owner returning name`, (o) => o.includes(E9N));
await as(B,'QA receipts: B cannot read A\'s photo of an expense B can\'t see', `select name from storage.objects where bucket_id='receipts' and name='${A}/${E9N}.jpg'`, (o) => o === '[]');
await as(A,'QA receipts: A uploads E9 photo', `insert into storage.objects(bucket_id,name) values ('receipts','${A}/${E9}.jpg')`, true);
await as(C,'QA receipts: C plants a non-uuid name in own folder', `insert into storage.objects(bucket_id,name) values ('receipts','${C}/x.png')`, true);
await as(B,'QA receipts: listing the bucket still works for B', `select name from storage.objects where bucket_id='receipts'`, (o) => o.includes(`${A}/${E9}.jpg`) && !o.includes('x.png'));
await as(B,'QA receipts: B cannot delete A\'s photo', `delete from storage.objects where bucket_id='receipts' and name='${A}/${E9}.jpg' returning id`, (o) => o === '[]');
await as(A,'QA receipts: A deletes own removed photo', `delete from storage.objects where bucket_id='receipts' and name='${A}/${E9}.jpg' returning id`, (o) => o !== '[]');
const ejr = (url, recurring = 'none') => `'${JSON.stringify({id: E9, group_id: G9, description: 'Dinner', category:'food', amount: 1000, currency:'NPR', original_amount: 1000, original_currency:'NPR', exchange_rate:1, split_mode:'equal', split_inputs:[], date:new Date().toISOString(), notes:'', receipt_url: url, recurring, last_recurred_at:null, deleted_at:null})}'::jsonb`;
await as(B,'QA receipt_url: an external URL is refused', `select save_expense(${ejr('https://tracker.example/p.gif')}, ${sh([[B,1000]])}, ${sh([[A,500],[B,500]])})`, false);
await as(B,'QA receipt_url: a storage path for another expense is refused', `select save_expense(${ejr(`storage:${A}/${E}.jpg`)}, ${sh([[B,1000]])}, ${sh([[A,500],[B,500]])})`, false);
await as(B,'QA receipt_url: storage:<uid>/<this expense>.jpg is accepted', `select save_expense(${ejr(`storage:${A}/${E9}.jpg`)}, ${sh([[B,1000]])}, ${sh([[A,500],[B,500]])})`, true);
await as(A,'QA expenses: the creator cannot hard-delete (tombstones only)', `delete from expenses where id='${E9}' returning id`, false);
await as(B,'QA expenses: E9 still there for B', `select id from expenses where id='${E9}'`, (o) => o.includes(E9));
await as(B,'QA groups: currency is fixed once the group has expenses', `update groups set currency='USD' where id='${G9}' returning currency`, false);
await as(A,'QA groups: an empty group can still change currency', `update groups set currency='USD' where id='${G9E}' returning currency`, (o) => o.includes('USD'));
await as(B,'QA setup: E9 recurring', `select save_expense(${ejr(null, 'monthly')}, ${sh([[B,1000]])}, ${sh([[A,500],[B,500]])})`, true);
await as(C,'QA outsider gets no answer from is_member_of / in_recurring_expense', `select is_member_of('${G9}','${B}') m, in_recurring_expense('${G9}','${B}',null) r`, (o) => o === '[{"m":false,"r":false}]');
await as(A,'QA member still gets answers', `select is_member_of('${G9}','${B}') m, in_recurring_expense('${G9}','${B}',null) r`, (o) => o === '[{"m":true,"r":true}]');
// Public share links (shared_summaries)
const TOK = 'tok_abcdefghijklmnopqrstuvwx', TOK2 = 'tok_zzzzzzzzzzzzzzzzzzzzzzzz';
const share = (tok, eid, by) => `insert into shared_summaries(token,expense_id,created_by,payload) values ('${tok}','${eid}','${by}','{"title":"Dinner"}')`;
await as(A,'SHARE A publishes a summary of an expense A can see', share(TOK,E9,A), true);
await as(C,'SHARE outsider C cannot publish A\'s expense', share(TOK2,E9,C), false);
await as(C,'SHARE C cannot publish as A', share(TOK2,E3,A), false);
await as(A,'SHARE a short (guessable) token is refused', share('short',E9,A), false);
await as(A,'SHARE A shares a deleted expense', share('tok_deleteddeleteddeleted0',E,A), true);
await as(C,'SHARE a deleted expense\'s link shows nothing', `select get_shared_summary('tok_deleteddeleteddeleted0') p`, (o) => o === '[{"p":null}]');
await as(C,'SHARE anyone with the token reads it', `select get_shared_summary('${TOK}') p`, (o) => o.includes('Dinner'));
await as(C,'SHARE a wrong token reads nothing', `select get_shared_summary('${TOK2}') p`, (o) => o === '[{"p":null}]');
await as(C,'SHARE C cannot list summaries', `select token from shared_summaries`, (o) => o === '[]');
await as(B,'SHARE B (group member) cannot list A\'s links either', `select token from shared_summaries`, (o) => o === '[]');
await as(B,'SHARE B cannot revoke A\'s link', `delete from shared_summaries where token='${TOK}' returning token`, (o) => o === '[]');
await as(A,'SHARE A revokes own link', `delete from shared_summaries where token='${TOK}' returning token`, (o) => o.includes(TOK));
// Public balance links (balance_shares): group / friend summaries readable by token, never listable
const bs = (kind, subj, by, tok = '') => `insert into balance_shares(${tok ? 'token,' : ''}kind,subject_id,created_by,payload) values (${tok ? `'${tok}',` : ''}'${kind}','${subj}','${by}','{"title":"Trip"}') returning token`;
await as(A,'BAL A shares a group A is in', bs('group',G9,A,'bal_aaaaaaaaaaaaaaaaaaaaaaaa'), true);
await as(C,'BAL outsider C cannot share A\'s group', bs('group',G9,C), false);
await as(C,'BAL C cannot share as A', bs('friend',B,A), false);
await as(A,'BAL one live link per group per person', bs('group',G9,A), false);
await as(A,'BAL a short (guessable) token is refused', bs('friend',B,A,'short'), false);
await as(A,'BAL A shares a friend balance', bs('friend',B,A,'bal_ffffffffffffffffffffffff'), true);
await as(C,'BAL anyone with the token reads it', `select get_balance_share('bal_aaaaaaaaaaaaaaaaaaaaaaaa') p`, (o) => o.includes('Trip') && o.includes('updated_at'));
await as(C,'BAL a wrong token reads nothing', `select get_balance_share('bal_zzzzzzzzzzzzzzzzzzzzzzzz') p`, (o) => o === '[{"p":null}]');
await as(C,'BAL C cannot list links', `select token from balance_shares`, (o) => o === '[]');
await as(B,'BAL B (group member) cannot list A\'s links', `select token from balance_shares`, (o) => o === '[]');
await as(B,'BAL B cannot change A\'s link', `update balance_shares set payload='{"title":"x"}' returning token`, (o) => o === '[]');
await as(A,'BAL A refreshes own link', `update balance_shares set payload='{"title":"Trip 2"}', updated_at=now() where token='bal_aaaaaaaaaaaaaaaaaaaaaaaa' returning token`, (o) => o.includes('bal_a'));
await as(A,'BAL A cannot move a link to another group', `update balance_shares set subject_id='${G9E}' where token='bal_aaaaaaaaaaaaaaaaaaaaaaaa' returning token`, false);
// Receipt copies on a link: anyone for 2 hours after sharing, then only the group's people, signed in
const SR = `shared-receipts/bal_aaaaaaaaaaaaaaaaaaaaaaaa/0.jpg`.replace('shared-receipts/', '');
await as(A,'SR sharer A uploads a receipt copy', `insert into storage.objects(bucket_id,name) values ('shared-receipts','${SR}')`, true);
await as(C,'SR outsider C cannot write into A\'s link folder', `insert into storage.objects(bucket_id,name) values ('shared-receipts','bal_aaaaaaaaaaaaaaaaaaaaaaaa/1.jpg')`, false);
await as(C,'SR within 2 hours anyone with the link sees it', `select name from storage.objects where bucket_id='shared-receipts'`, (o) => o.includes(SR));
await as(A,'SR the app cannot set its own window', `update balance_shares set receipts_until=now()+interval '30 days' where token='bal_aaaaaaaaaaaaaaaaaaaaaaaa' returning token`, false);
await as(A,'SR the app cannot insert a long window', `insert into balance_shares(kind,subject_id,payload,receipts_until) values ('friend','${C}','{}',now()+interval '30 days') returning token`, false);
await db.exec(`update balance_shares set receipts_until = now() - interval '1 minute' where token='bal_aaaaaaaaaaaaaaaaaaaaaaaa'`);
await as(C,'SR after 2 hours an outsider no longer sees it', `select name from storage.objects where bucket_id='shared-receipts'`, (o) => o === '[]');
await as(B,'SR after 2 hours group member B still sees it', `select name from storage.objects where bucket_id='shared-receipts'`, (o) => o.includes(SR));
await as(A,'SR after 2 hours sharer A still sees it', `select name from storage.objects where bucket_id='shared-receipts'`, (o) => o.includes(SR));
await as(B,'SR B cannot reopen A\'s window', `select open_balance_share_receipts('bal_aaaaaaaaaaaaaaaaaaaaaaaa')`, true);
await as(C,'SR ...so it stays closed', `select name from storage.objects where bucket_id='shared-receipts'`, (o) => o === '[]');
await as(A,'SR sharer A shares again: 2 more hours', `select open_balance_share_receipts('bal_aaaaaaaaaaaaaaaaaaaaaaaa')`, true);
await as(C,'SR ...and anyone with the link sees it again', `select name from storage.objects where bucket_id='shared-receipts'`, (o) => o.includes(SR));
await as(C,'SR the page learns when the window ends', `select get_balance_share('bal_aaaaaaaaaaaaaaaaaaaaaaaa') p`, (o) => o.includes('receipts_until'));
await as(B,'BAL B cannot stop A\'s link', `delete from balance_shares where token='bal_ffffffffffffffffffffffff' returning token`, (o) => o === '[]');
await as(A,'BAL A stops own link', `delete from balance_shares where token='bal_ffffffffffffffffffffffff' returning token`, (o) => o.includes('bal_f'));
await as(C,'BAL a stopped link reads nothing', `select get_balance_share('bal_ffffffffffffffffffffffff') p`, (o) => o === '[{"p":null}]');
// Group photos: <group id>/... in the private group-photos bucket, for that group's members only
const gp = `${G9}/photo.jpg`;
await as(A,'GP member A uploads the group photo', `insert into storage.objects(bucket_id,name) values ('group-photos','${gp}')`, true);
await as(A,'GP member A replaces it', `update storage.objects set owner=owner where bucket_id='group-photos' and name='${gp}' returning id`, (o) => o !== '[]');
await as(B,'GP member B reads it', `select name from storage.objects where bucket_id='group-photos'`, (o) => o.includes(gp));
await as(C,'GP outsider C cannot read it', `select name from storage.objects where bucket_id='group-photos'`, (o) => o === '[]');
await as(C,'GP outsider C cannot upload into the group folder', `insert into storage.objects(bucket_id,name) values ('group-photos','${G9}/evil.jpg')`, false);
await as(C,'GP outsider C cannot overwrite it', `update storage.objects set owner=owner where bucket_id='group-photos' returning id`, (o) => o === '[]');
await as(C,'GP outsider C cannot delete it', `delete from storage.objects where bucket_id='group-photos' returning id`, (o) => o === '[]');
await as(A,'GP a non-group folder is refused', `insert into storage.objects(bucket_id,name) values ('group-photos','x/photo.jpg')`, false);
await as(A,'GP photo_path in this group\'s folder is accepted', `update groups set photo_path='${gp}' where id='${G9}' returning photo_path`, (o) => o.includes(gp));
await as(A,'GP photo_path in another group\'s folder is refused', `update groups set photo_path='${G9E}/photo.jpg' where id='${G9}' returning photo_path`, false);
await as(C,'GP outsider C cannot change photo_path', `update groups set photo_path=null where id='${G9}' returning photo_path`, (o) => o === '[]');
await as(B,'GP member B removes the photo', `delete from storage.objects where bucket_id='group-photos' and name='${gp}' returning id`, (o) => o !== '[]');
// Delete account: gone entirely when nothing shared names them; otherwise "Deleted user", sign-in blocked
const DX='00000000-0000-4000-8000-00000000de01', DY='00000000-0000-4000-8000-00000000de02';
await db.exec(`insert into auth.users(id,email) values ('${DX}','dx@x'),('${DY}','dy@x'); insert into profiles(id,email,name) values ('${DX}','dx@x','DX'),('${DY}','dy@x','E');
insert into auth.identities values ('${DY}');`);
await as(DX,'DEL DX (nothing shared) deletes the account', `select delete_my_account()`, true);
const adminCheck = async (label, q, ok) => { const out = JSON.stringify((await db.query(q)).rows); const pass = ok(out); if (!pass) bad++; console.log(pass ? 'PASS' : 'XXXX', label, '->', out.slice(0, 160)); };
await adminCheck('DEL ...DX is gone', `select (select count(*) from profiles where id='${DX}') + (select count(*) from auth.users where id='${DX}') n`, (o) => o === '[{"n":0}]');
await as(DY,'DEL E sets up a group', `insert into groups(id,name,emoji,color,currency,simplify_debts,created_at) values ('${G9E.slice(0,-2)}ee','E','x','#000','NPR',false,now())`, true);
await as(DY,'DEL E (named in a group) deletes the account', `select delete_my_account()`, true);
await adminCheck('DEL ...E is now a blocked "Deleted user" with no identities', `select p.name, u.banned_until = 'infinity' blocked, (select count(*) from auth.identities where user_id='${DY}') i from profiles p join auth.users u on u.id=p.id where p.id='${DY}'`, (o) => o.includes('Deleted user') && o.includes('"blocked":true') && o.includes('"i":0'));
{
  const r = (await db.query(`select id, file_size_limit, allowed_mime_types from storage.buckets order by id`)).rows;
  const ok = r.length === 5 && r.every((x) => x.file_size_limit === 5242880 && !x.allowed_mime_types.includes('text/html'));
  if (!ok) bad++;
  console.log(ok ? 'PASS' : 'XXXX', 'QA buckets are images only, 5 MiB ->', JSON.stringify(r));
}

// Logged-out callers: only the share page's functions answer; every other owner-rights function refuses.
{
  await db.exec('grant usage on schema public to anon');
  const anon = async (label, q, expect) => {
    let ok, out = '';
    try { await db.exec(`reset role; select set_config('request.jwt.sub','',false); set role anon;`); out = JSON.stringify((await db.query(q)).rows).slice(0, 120); ok = true; }
    catch (e) { ok = false; out = e.message; }
    await db.exec('reset role');
    const pass = ok === expect; if (!pass) bad++;
    console.log(pass ? 'PASS' : 'XXXX', `${label} [expected ${expect ? 'OK' : 'REJECT'}] ->`, out);
  };
  await anon('LK1 anon cannot call save_expense', save(E, G, [[A, 1000]], [[A, 500], [B, 500]]), false);
  await anon('LK2 anon cannot call member_balance', `select member_balance('${G}','${A}',null)`, false);
  await anon('LK3 anon cannot call find_profile_by_email', `select * from find_profile_by_email('a@x')`, false);
  await anon('LK4 anon cannot call delete_my_account', `select delete_my_account()`, false);
  await anon('LK5 anon cannot call sync_fingerprint', `select sync_fingerprint()`, false);
  await anon('LK6 anon can still open a share link', `select get_balance_share('nosuchtokennosuchtoken00')`, true);
  await anon('LK7 anon can still ask if shared receipts are visible', `select balance_share_receipts_visible('nosuchtokennosuchtoken00')`, true);
  await as(A, 'LK8 signed-in A can still call member_balance', `select member_balance('${G}','${A}',null)`, true);
}
// Sync fingerprint: the same until something A can see changes; C's is untouched by A's group.
{
  const fp = async (u) => { await db.exec(`reset role; select set_config('request.jwt.sub','${u}',false); set role authenticated;`); const r = (await db.query('select sync_fingerprint() f')).rows[0].f; await db.exec('reset role'); return r; };
  const a1 = await fp(A), a2 = await fp(A), c1 = await fp(C);
  await as(A, 'FP1 group rename for the fingerprint test', `update groups set name='Trip renamed' where id='${G}'`, true);
  const a3 = await fp(A), c2 = await fp(C);
  const checks = [['FP2 unchanged data gives the same fingerprint', a1 === a2], ['FP3 a change A can see changes it', a3 !== a1], ['FP4 a change C cannot see leaves C alone', c1 === c2], ['FP5 users see different fingerprints', a1 !== c1]];
  for (const [label, ok] of checks) { if (!ok) bad++; console.log(ok ? 'PASS' : 'XXXX', label); }
}
console.log(bad ? `\n${bad} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(bad ? 1 : 0);
