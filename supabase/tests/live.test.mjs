// Live two-account round trip against a running Supabase (local `supabase start` or hosted).
// Mirrors the calls src/infrastructure/supabase/repositories/ makes. Run: npm run test:live  (reads .env)
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env)');

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
};
const ok = ({ data, error }) => {
  if (error) throw new Error(`${error.code ?? ''} ${error.message}`);
  return data;
};
/** Same rule as isRejection() in src/core/sync/syncMerge.ts: the server said no (roll back), vs couldn't answer (retry). */
const rejected = (error) => !!error && /^(22|23|42|P0|PGRST)/.test(error.code ?? '');

async function account(name) {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const email = `${name.toLowerCase()}-${Date.now()}@splitease.test`;
  const { data, error } = await c.auth.signUp({ email, password: 'test-password-123', options: { data: { name } } });
  if (error) throw error;
  assert.ok(data.session, 'sign-up should return a session (email confirmation off)');
  const id = data.user.id;
  ok(await c.from('profiles').upsert({ id, email, name, color: '#2563EB' }, { onConflict: 'id', ignoreDuplicates: true }));
  return { c, id, email, name };
}

const expense = (id, groupId, amount, payers, splits) => ({
  e: {
    id, group_id: groupId, description: 'Dinner at Thamel', category: 'food', amount, currency: 'NPR',
    original_amount: amount, original_currency: 'NPR', exchange_rate: 1, split_mode: 'equal', split_inputs: [],
    date: new Date().toISOString(), notes: '', receipt_url: null, recurring: 'none', last_recurred_at: null, deleted_at: null,
  },
  payers: payers.map(([user_id, amount]) => ({ user_id, amount })),
  splits: splits.map(([user_id, amount]) => ({ user_id, amount })),
});

console.log(`Live sync test against ${url}`);
const A = await account('Asha');
const B = await account('Bikram');
const C = await account('Chandra'); // outsider
const gid = randomUUID();
const eid = randomUUID();

await check('A finds B by exact email (friend lookup)', async () => {
  const rows = ok(await A.c.rpc('find_profile_by_email', { p_email: B.email }));
  assert.equal(rows?.[0]?.id, B.id);
});

await check('A creates a group with B (groups + members upsert, like push())', async () => {
  ok(await A.c.from('groups').upsert({ id: gid, name: 'Flat 4B', emoji: 'home', color: '#8B5CF6', currency: 'NPR', simplify_debts: true, created_at: new Date().toISOString() }, { onConflict: 'id' }));
  ok(await A.c.from('group_members').upsert([{ group_id: gid, user_id: A.id }, { group_id: gid, user_id: B.id }], { onConflict: 'group_id,user_id', ignoreDuplicates: true }));
});

await check('A saves an expense atomically via save_expense', async () => {
  ok(await A.c.rpc('save_expense', expense(eid, gid, 240000, [[A.id, 240000]], [[A.id, 120000], [B.id, 120000]])));
});

await check('B pulls: sees the group, expense, payers, splits and A’s profile', async () => {
  const groups = ok(await B.c.from('groups').select('*').eq('id', gid));
  const exp = ok(await B.c.from('expenses').select('*').eq('id', eid));
  const splits = ok(await B.c.from('expense_splits').select('*').eq('expense_id', eid));
  const prof = ok(await B.c.from('profiles').select('id,name').eq('id', A.id));
  assert.equal(groups.length, 1);
  assert.equal(Number(exp[0].amount), 240000);
  assert.equal(splits.reduce((a, s) => a + Number(s.amount), 0), 240000);
  assert.equal(prof[0]?.name, 'Asha');
});

await check('B comments and records a settlement; A sees both', async () => {
  ok(await B.c.from('expense_comments').upsert({ id: randomUUID(), expense_id: eid, user_id: B.id, text: 'Paid you back in cash', created_at: new Date().toISOString() }, { onConflict: 'id', ignoreDuplicates: true }));
  const sid = randomUUID();
  ok(await B.c.from('settlements').upsert({ id: sid, group_id: gid, from_id: B.id, to_id: A.id, amount: 120000, currency: 'NPR', method: 'Cash', date: new Date().toISOString(), status: 'pending' }, { onConflict: 'id', ignoreDuplicates: true }));
  assert.equal(ok(await A.c.from('expense_comments').select('id').eq('expense_id', eid)).length, 1);
  assert.equal(ok(await A.c.from('settlements').select('id').eq('group_id', gid)).length, 1);
  // Confirmation workflow: B can't confirm own payment; A (recipient) can, and B is notified.
  assert.ok(rejected((await B.c.rpc('respond_settlement', { p_id: sid, p_accept: true })).error));
  assert.equal(ok(await A.c.from('notifications').select('type').eq('settlement_id', sid))[0]?.type, 'settlement_reported');
  ok(await A.c.rpc('respond_settlement', { p_id: sid, p_accept: true }));
  assert.equal(ok(await B.c.from('settlements').select('status').eq('id', sid))[0]?.status, 'confirmed');
  assert.equal(ok(await B.c.from('notifications').select('type').eq('settlement_id', sid))[0]?.type, 'settlement_confirmed');
});

await check('A logs activity; B sees it', async () => {
  ok(await A.c.from('activity').upsert({ id: randomUUID(), group_id: gid, expense_id: eid, type: 'expense_created', text: `@{${A.id}} added "Dinner at Thamel"`, category: 'food', at: new Date().toISOString() }, { onConflict: 'id', ignoreDuplicates: true }));
  assert.ok(ok(await B.c.from('activity').select('id').eq('group_id', gid)).length >= 1);
});

await check('B edits the shared expense; A pulls the new amount', async () => {
  ok(await B.c.rpc('save_expense', expense(eid, gid, 300000, [[A.id, 300000]], [[A.id, 150000], [B.id, 150000]])));
  assert.equal(Number(ok(await A.c.from('expenses').select('amount').eq('id', eid))[0].amount), 300000);
});

await check('Server rejects payers/splits that don’t add up → app rolls back', async () => {
  const { error } = await A.c.rpc('save_expense', expense(eid, gid, 300000, [[A.id, 300000]], [[A.id, 100000], [B.id, 100000]]));
  assert.ok(rejected(error), `expected a rejection, got ${JSON.stringify(error)}`);
  assert.equal(Number(ok(await A.c.from('expenses').select('amount').eq('id', eid))[0].amount), 300000, 'server copy unchanged');
});

await check('Outsider C can’t see the group or write into it (rejected, not retried)', async () => {
  assert.equal(ok(await C.c.from('groups').select('id').eq('id', gid)).length, 0);
  assert.equal(ok(await C.c.from('expenses').select('id').eq('id', eid)).length, 0);
  const { error } = await C.c.rpc('save_expense', expense(randomUUID(), gid, 1000, [[C.id, 1000]], [[C.id, 1000]]));
  assert.ok(rejected(error), `expected a rejection, got ${JSON.stringify(error)}`);
  const s = await C.c.from('settlements').insert({ id: randomUUID(), group_id: gid, from_id: C.id, to_id: A.id, amount: 500, currency: 'NPR', method: 'Cash', date: new Date().toISOString() });
  assert.ok(rejected(s.error), `expected settlement rejection, got ${JSON.stringify(s.error)}`);
});

await check('Security: no group takeover, no third-party debts, no email squatting', async () => {
  assert.ok(rejected((await B.c.from('groups').update({ created_by: B.id }).eq('id', gid)).error), 'created_by must be immutable');
  ok(await B.c.from('groups').delete().eq('id', gid));
  assert.equal(ok(await A.c.from('groups').select('id').eq('id', gid)).length, 1, 'group survives a non-creator delete');
  const { error } = await C.c.rpc('save_expense', expense(randomUUID(), null, 5000, [[A.id, 5000]], [[B.id, 5000]]));
  assert.ok(rejected(error), `expected a rejection, got ${JSON.stringify(error)}`);
  assert.ok(rejected((await C.c.from('profiles').update({ email: `squat-${Date.now()}@splitease.test` }).eq('id', C.id)).error), 'email must match the sign-in email');
});

await check('Guests: A adds a guest to the group and splits with them; B sees the guest, C does not', async () => {
  const guest = randomUUID(), ge = randomUUID();
  ok(await A.c.from('guest_profiles').upsert({ id: guest, display_name: 'Hari', note: 'cousin' }, { onConflict: 'id' }));
  ok(await A.c.from('group_members').upsert([{ group_id: gid, guest_id: guest }], { onConflict: 'group_id,guest_id', ignoreDuplicates: true }));
  ok(await A.c.rpc('save_expense', { ...expense(ge, gid, 3000, [], []), payers: [{ guest_id: guest, amount: 3000 }], splits: [{ user_id: A.id, amount: 1500 }, { guest_id: guest, amount: 1500 }] }));
  assert.equal(ok(await B.c.from('guest_profiles').select('display_name').eq('id', guest))[0]?.display_name, 'Hari');
  assert.equal(ok(await C.c.from('guest_profiles').select('id').eq('id', guest)).length, 0);
  // Link: the guest's rows move to C's account in one call; C now sees the group.
  assert.ok(rejected((await B.c.rpc('link_guest', { p_guest: guest, p_profile: B.id })).error), 'only the creator links');
  ok(await A.c.rpc('link_guest', { p_guest: guest, p_profile: C.id }));
  assert.equal(ok(await C.c.from('expense_splits').select('amount').eq('expense_id', ge).eq('user_id', C.id))[0]?.amount, 1500);
  ok(await C.c.from('group_members').delete().eq('group_id', gid).eq('user_id', C.id)); // C leaves again for the checks below
});

await check('Payment QR: owner uploads to the private bucket; group member reads it, outsider cannot', async () => {
  const path = `${A.id}/qr.jpg`;
  const png = new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/jpeg' });
  ok(await A.c.storage.from('payment-qr').upload(path, png, { upsert: true, contentType: 'image/jpeg' }));
  ok(await A.c.storage.from('payment-qr').upload(path, png, { upsert: true, contentType: 'image/jpeg' })); // replace
  ok(await A.c.from('payment_profiles').upsert({ user_id: A.id, provider_name: 'eSewa', account_display_name: 'Asha', qr_path: path }, { onConflict: 'user_id' }));
  assert.equal(ok(await B.c.from('payment_profiles').select('provider_name').eq('user_id', A.id))[0]?.provider_name, 'eSewa');
  assert.ok(ok(await B.c.storage.from('payment-qr').createSignedUrl(path, 60))?.signedUrl);
  const D = await account('Dev'); // shares nothing with A
  assert.ok((await D.c.storage.from('payment-qr').createSignedUrl(path, 60)).error, 'stranger cannot read the QR');
  assert.equal(ok(await D.c.from('payment_profiles').select('id').eq('user_id', A.id)).length, 0);
  assert.ok((await B.c.storage.from('payment-qr').upload(`${A.id}/evil.jpg`, png)).error, 'nobody writes into another folder');
  ok(await A.c.storage.from('payment-qr').remove([path]));
});

console.log(`\n${passed} live checks passed`);
