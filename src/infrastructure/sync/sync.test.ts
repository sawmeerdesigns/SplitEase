/// <reference types="node" />
// Sync against an in-memory fake server (testing/fakeServer.mjs); RN / Expo / Supabase are stubbed (testing/hooks.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Expense } from '../../core/types/index.ts';

registerHooks({ resolve: (await import('../../test-utils/hooks.mjs')).resolve });
const { makeServer: make, ME } = await import('../../test-utils/fakeServer.mjs');
const makeServer = (): any => make();
const stubs: any = await import('../../test-utils/stubs.mjs');
const { useStore } = await import('../../store/index.ts');
const { receiptUrl } = await import('../supabase/repositories/storage.repo.ts');
const { signIn, startRecovery } = await import('../supabase/repositories/auth.repo.ts');
const { syncNow } = await import('../supabase/repositories/sync.repo.ts');
const g = globalThis as any;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
after(() => setTimeout(() => process.exit(), 20)); // the app's retry timers would keep the process alive

const fresh = () => {
  const srv = makeServer();
  g.__log.length = 0;
  g.__notes.length = 0;
  useStore.getState().startSession({ userId: ME, mode: 'cloud' }, { users: [{ id: ME, email: 'me@x.io', name: 'Me', color: '#000' }] });
  return srv;
};
let n = 0;
const expense = (o: Partial<Expense>): Expense => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, groupId: null, description: 'Dinner', category: 'food', amount: 1000, currency: 'NPR', originalAmount: 1000,
  originalCurrency: 'NPR', exchangeRate: 1, payers: [{ userId: ME, amount: 1000 }], splits: [{ userId: ME, amount: 1000 }], splitMode: 'equal', splitInputs: [],
  date: new Date().toISOString(), notes: '', receiptUri: null, recurring: 'none', comments: [], createdBy: ME, ...o,
});
const offline = () => ({ data: null, error: { message: 'TypeError: fetch failed', code: '' } });

test('a guest that could not be pushed keeps the group, expense and payment that use it (they retry)', async () => {
  const srv = fresh();
  const guest = useStore.getState().addGuest('Ram', '');
  const grp = useStore.getState().addGroup({ name: 'Trip', emoji: 'x', memberIds: [ME, guest.id], currency: 'NPR' });
  const e = expense({ groupId: grp.id, splits: [{ userId: ME, amount: 500 }, { userId: guest.id, amount: 500 }] });
  const solo = expense({ splits: [{ userId: ME, amount: 500 }, { userId: guest.id, amount: 500 }] });
  useStore.getState().saveExpense(e);
  useStore.getState().saveExpense(solo);
  srv.inject['guest_profiles:upsert'] = offline;
  await assert.rejects(syncNow(), /couldn't reach the server/);
  const st = useStore.getState();
  assert.deepEqual(g.__notes.filter(([t]: string[]) => t === 'Change undone'), []);
  assert.ok(st.expenses.some((x) => x.id === e.id) && st.expenses.some((x) => x.id === solo.id), 'expense lost');
  assert.deepEqual(st.groups.find((x) => x.id === grp.id)?.memberIds, [ME, guest.id]);
  for (const id of [guest.id, grp.id, e.id, solo.id]) assert.ok(st.dirty.includes(id), `${id} should stay dirty`);
  assert.ok(!g.__log.some((o: any) => o.fn === 'save_expense'), 'expenses wait for their guest');
});

test('a new group skipped for its failed guest also holds back its expenses that do not name the guest', async () => {
  const srv = fresh();
  const guest = useStore.getState().addGuest('Ram', '');
  const grp = useStore.getState().addGroup({ name: 'Trip', emoji: 'x', memberIds: [ME, guest.id], currency: 'NPR' });
  const e = expense({ groupId: grp.id });
  useStore.getState().saveExpense(e);
  srv.inject['guest_profiles:upsert'] = offline;
  await assert.rejects(syncNow(), /couldn't reach the server/);
  assert.deepEqual(g.__notes.filter(([t]: string[]) => t === 'Change undone'), []);
  assert.ok(!g.__log.some((o: any) => o.fn === 'save_expense'), 'the expense waits for its group');
  assert.ok(useStore.getState().dirty.includes(e.id));
});

test('an edit made while a slow sync runs is pushed when that sync ends', async () => {
  const srv = fresh();
  let slow = true;
  srv.inject['expenses:select'] = () => (slow ? sleep(1800).then(() => ((slow = false), { data: [], error: null })) : null);
  const running = syncNow();
  await sleep(50);
  const e = expense({ description: 'Taxi' });
  useStore.getState().saveExpense(e); // its 1.5 s debounce fires while the pull above is still running
  await running;
  for (let i = 0; i < 40 && !g.__log.some((o: any) => o.fn === 'save_expense'); i++) await sleep(50);
  assert.ok(g.__log.some((o: any) => o.fn === 'save_expense' && o.args.e.id === e.id), 'never pushed');
  for (let i = 0; i < 40 && useStore.getState().syncState !== 'idle'; i++) await sleep(50);
});

test('a refused receipt photo never rolls back the expense', async () => {
  const srv = fresh();
  srv.inject['storage.upload'] = () => ({ data: null, error: { message: 'new row violates row-level security policy', status: 400, statusCode: '403' } });
  const e = expense({ description: 'Lunch', receiptUri: 'data:image/jpeg;base64,/9j/2Q==' });
  useStore.getState().saveExpense(e);
  await syncNow();
  assert.ok(useStore.getState().expenses.some((x) => x.id === e.id), 'expense deleted');
  assert.equal(srv.t.expenses.find((x: any) => x.id === e.id)?.receipt_url, null);
  assert.ok(g.__notes.some(([t]: string[]) => t === 'Receipt not attached'));
});

test('a group photo picked offline uploads after the group and its members; removing it clears and deletes it', async () => {
  const srv = fresh();
  const grp = useStore.getState().addGroup({ name: 'Trip', emoji: 'x', memberIds: [ME], currency: 'NPR', photo: 'data:image/jpeg;base64,/9j/2Q==' });
  await syncNow();
  const log = g.__log as any[];
  const up = log.findIndex((o) => o.kind === 'storage.upload' && o.bucket === 'group-photos' && o.path === `${grp.id}/photo.jpg`);
  assert.ok(up > log.findIndex((o) => o.table === 'group_members' && o.kind === 'upsert'), 'uploaded before the member row existed');
  assert.ok(log.some((o) => o.table === 'groups' && o.kind === 'update' && o.row.photo_path === `${grp.id}/photo.jpg`));
  assert.ok(!('photo_path' in log.find((o) => o.table === 'groups' && o.kind === 'upsert').row), 'a push without a change must not touch photo_path');
  g.__log.length = 0;
  srv.t.groups[0].photo_path = `${grp.id}/photo.jpg`;
  useStore.getState().updateGroup(grp.id, { photo: null });
  await syncNow();
  assert.equal(g.__log.find((o: any) => o.table === 'groups' && o.kind === 'upsert').row.photo_path, null);
  assert.ok(g.__log.some((o: any) => o.kind === 'storage.remove' && o.bucket === 'group-photos' && o.paths[0] === `${grp.id}/photo.jpg`));
});

test('a refused group photo never rolls back the group', async () => {
  const srv = fresh();
  srv.inject['storage.upload'] = () => ({ data: null, error: { message: 'mime type not supported', status: 400, statusCode: '415' } });
  const grp = useStore.getState().addGroup({ name: 'Trip', emoji: 'x', memberIds: [ME], currency: 'NPR', photo: 'data:image/gif;base64,R0lGOD==' });
  await syncNow();
  assert.ok(useStore.getState().groups.some((x) => x.id === grp.id), 'group lost');
  assert.ok(g.__notes.some(([t]: string[]) => t === 'Group photo not saved'));
  assert.deepEqual(g.__notes.filter(([t]: string[]) => t === 'Change undone'), []);
});

test('a receipt URL that is not ours is never fetched', async () => {
  assert.equal(await receiptUrl('https://tracker.example/pixel.gif'), '');
  assert.equal(await receiptUrl('file:///tmp/r.jpg'), 'file:///tmp/r.jpg');
});

test('sign-in succeeds even when the first sync fails', async () => {
  const srv = makeServer();
  srv.inject['expenses:select'] = offline;
  stubs.supabase.auth.signInWithPassword = async () => ({ data: { session: {}, user: { id: ME, email: 'me@x.io', user_metadata: {} } }, error: null });
  await signIn('me@x.io', 'secret1', false);
  assert.equal(useStore.getState().session?.userId, ME);
  assert.equal(useStore.getState().syncState, 'error');
});

test('a reset link for another account does not replace the signed-in session', async () => {
  fresh();
  const OTHER = '22222222-2222-4222-8222-222222222222';
  const sessions: string[] = [];
  g.__auth = () => ({ data: { session: { user: { id: ME }, access_token: 'a-me', refresh_token: 'r-me' } }, error: null });
  stubs.supabase.auth.setSession = async ({ access_token }: { access_token: string }) => {
    sessions.push(access_token);
    return { data: { session: { user: { id: access_token === 'a-me' ? ME : OTHER } } }, error: null };
  };
  await assert.rejects(startRecovery({ kind: 'tokens', accessToken: 'a-other', refreshToken: 'r-other' }), /different account/);
  assert.deepEqual(sessions, ['a-other', 'a-me']);
  await startRecovery({ kind: 'tokens', accessToken: 'a-me', refreshToken: 'r-me' }); // my own link still works
});

test('an unchanged server fingerprint skips the full download; a changed one or a refused change does not', async () => {
  const srv = fresh();
  let print = 'one';
  srv.inject['rpc:sync_fingerprint'] = () => ({ data: print, error: null });
  const selects = () => g.__log.filter((o: any) => o.kind === 'select' && o.table === 'expenses').length;
  await syncNow();
  const first = selects();
  assert.ok(first > 0, 'the first sync downloads everything');
  await syncNow();
  assert.equal(selects(), first, 'same fingerprint: nothing downloaded');
  print = 'two';
  await syncNow();
  assert.ok(selects() > first, 'new fingerprint: downloads again');
  const before = selects();
  srv.inject['rpc:save_expense'] = () => ({ data: null, error: { code: 'P0001', message: 'refused' } });
  useStore.getState().saveExpense(expense({ description: 'Refused' }));
  await syncNow();
  assert.ok(selects() > before, 'a refused change pulls to roll back');
  assert.ok(!useStore.getState().expenses.some((e) => e.description === 'Refused'), 'rolled back');
});

test('the full download names its columns, and each one exists in the schema', async () => {
  fresh();
  await syncNow();
  const { readFileSync } = await import('node:fs');
  const schema = readFileSync(new URL('../../../supabase/schema.sql', import.meta.url), 'utf8');
  const pages = g.__log.filter((o: any) => o.kind === 'select' && o.range);
  assert.equal(new Set(pages.map((o: any) => o.table)).size, 14, 'every synced table');
  for (const o of pages) {
    assert.ok(o.columns && o.columns !== '*', `${o.table} lists its columns`);
    // the table's create statement plus any columns added to it later
    const own = [...schema.matchAll(new RegExp(`create table (?:if not exists )?(?:public\\.)?${o.table}\\s*\\(([\\s\\S]*?)\\n\\);|alter table (?:public\\.)?${o.table}\\s+add column (?:if not exists )?(\\w+)`, 'g'))].map((m) => m[1] ?? m[2]).join('\n');
    for (const c of o.columns.split(',')) assert.match(own, new RegExp(`(^|\\n)\\s*${c}\\b`), `${o.table}.${c} is in schema.sql`);
  }
});

test('app links for Supabase redirects have two slashes, as the redirect list has them', async () => {
  const { appUrl, resetRedirectUrl } = await import('../supabase/repositories/auth.repo.ts');
  assert.equal(appUrl('/auth-callback'), 'fracx://auth-callback');
  assert.equal(resetRedirectUrl(), 'fracx://reset-password');
});
