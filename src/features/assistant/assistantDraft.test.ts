/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { ConfirmDeps, DraftContext } from './assistantDraft.ts';
import { parseExpenseText } from '../../core/parsing/expenseParser.ts';
import type { Expense, Group, User } from '../../core/types/index.ts';

// assistantDraft.ts imports core via '@/': register the test loader (resolves '@/'), then load it.
registerHooks({ resolve: (await import('../../test-utils/hooks.mjs')).resolve });
const { buildDraft, confirmDraft, draftToPrefill, GUEST_PREFIX, resolveGroupHint, resolveName } = await import('./assistantDraft.ts');

const u = (id: string, name: string, guest = false): User => ({ id, name, email: guest ? '' : `${id}@x`, color: '#000', ...(guest ? { guest: { createdBy: 'me', note: '' } } : {}) });
const users = [u('me', 'Aarav Shrestha'), u('rahul', 'Rahul Mehta'), u('sita', 'Sita Karki'), u('sita2', 'Sita Thapa'), u('bikash', 'Bikash Thapa'), u('hari', 'Hari', true)];
const flat: Group = { id: 'flat', name: 'Flat 4B', emoji: 'home', color: '#000', memberIds: ['me', 'bikash', 'sita'], currency: 'NPR', simplifyDebts: true, createdAt: '' };
const trip: Group = { id: 'trip', name: 'Pokhara Trip', emoji: 'x', color: '#000', memberIds: ['me', 'rahul', 'sita'], currency: 'NPR', simplifyDebts: true, createdAt: '' };
const ctx: DraftContext = { me: 'me', users, groups: [flat, trip], defaultCurrency: 'NPR' };
const NOW = new Date(2026, 11, 7, 15);
const parse = (t: string) => parseExpenseText(t, { now: NOW, knownNames: users.map((x) => x.name) });
const spy = () => {
  const calls: { saved: Expense[]; guests: string[]; members: string[][] } = { saved: [], guests: [], members: [] };
  let n = 0;
  const deps: ConfirmDeps = {
    addGuest: (name) => { calls.guests.push(name); return u(`g${++n}`, name, true); },
    addGroupMembers: (_g, ids) => calls.members.push(ids),
    saveExpense: (e) => calls.saved.push(e),
    newId: () => 'e1',
  };
  return { calls, deps };
};
const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);

test('name resolution: unique, ambiguous, unknown', () => {
  assert.equal(resolveName('Rahul', users, 'me').status, 'unique');
  const amb = resolveName('Sita', users, 'me');
  assert.equal(amb.status, 'ambiguous');
  assert.deepEqual(amb.matches.map((m) => m.id), ['sita', 'sita2']);
  assert.equal(resolveName('Zed', users, 'me').status, 'unknown');
  assert.equal(resolveName('Aarav', users, 'me').status, 'unknown'); // never resolves to yourself
  // within a group, only its members count: Sita is unique in Pokhara Trip
  assert.equal(resolveName('Sita', users.filter((x) => trip.memberIds.includes(x.id)), 'me').status, 'unique');
});

test('group hints', () => {
  assert.deepEqual(resolveGroupHint('roommates', ctx.groups).map((g) => g.id), ['flat']);
  assert.deepEqual(resolveGroupHint('pokhara trip', ctx.groups).map((g) => g.id), ['trip']);
  assert.deepEqual(resolveGroupHint('family', ctx.groups), []);
});

test('ambiguous name blocks confirm until picked; then equal split is exact', () => {
  const p = parse('I had lunch with Rahul and Sita. The total bill was Rs. 1,000.');
  let d = buildDraft(p, ctx, { groupId: null, picks: {} });
  assert.ok(d.errors.some((e) => /Which Sita/.test(e)));
  const { calls, deps } = spy();
  assert.throws(() => confirmDraft(d, ctx, deps));
  assert.equal(calls.saved.length, 0);
  d = buildDraft(p, ctx, { groupId: null, picks: { Sita: 'sita2' } });
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.participantIds, ['me', 'rahul', 'sita2']);
  assert.deepEqual(d.splits.map((s) => s.amount), [33334, 33333, 33333]);
  assert.ok(d.warnings.some((w) => /assumes you paid/.test(w)));
  const e = confirmDraft(d, ctx, deps);
  assert.equal(calls.saved.length, 1);
  assert.equal(sum(e.splits), 100000);
  assert.equal(sum(e.payers), 100000);
  assert.deepEqual(e.payers, [{ userId: 'me', amount: 100000 }]);
});

test('unknown name -> guest only on confirm, never an account', () => {
  const p = parse('Pizza Rs 900 with Zed, I paid');
  const d0 = buildDraft(p, ctx, { groupId: null, picks: {} });
  assert.ok(d0.errors.some((e) => /Zed isn’t/.test(e)));
  const d = buildDraft(p, ctx, { groupId: null, picks: { Zed: 'guest' } });
  assert.deepEqual(d.errors, []);
  assert.ok(d.participantIds.includes(GUEST_PREFIX + 'Zed'));
  const { calls, deps } = spy();
  assert.equal(calls.guests.length, 0); // building the draft created nobody
  const e = confirmDraft(d, ctx, deps);
  assert.deepEqual(calls.guests, ['Zed']);
  assert.ok(e.splits.some((s) => s.userId === 'g1'));
  assert.ok(!e.splits.some((s) => s.userId.startsWith(GUEST_PREFIX)));
  // or the unknown name was a typo for someone you know: picking them works, picking a stranger doesn't
  assert.deepEqual(buildDraft(p, ctx, { groupId: null, picks: { Zed: 'bikash' } }).errors, []);
  assert.ok(buildDraft(p, ctx, { groupId: 'trip', picks: { Zed: 'bikash' } }).errors.length > 0);
});

test('shares are recomputed by the calculator (pizza by slices)', () => {
  const p = parse('We ordered pizza for Rs. 2,500. I had two slices, Rahul had three, and Sita had one.');
  const d = buildDraft(p, ctx, { groupId: 'trip', picks: {} });
  assert.deepEqual(d.errors, []);
  assert.equal(d.mode, 'shares');
  assert.deepEqual(Object.fromEntries(d.splits.map((s) => [s.userId, s.amount])), { me: 83333, rahul: 125000, sita: 41667 });
});

test('group hint: all members split equally; outsiders rejected', () => {
  const p = parse('Yesterday, I bought groceries for Rs. 3,000. Split equally between the roommates.');
  const d = buildDraft(p, ctx, { groupId: 'flat', picks: {} });
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.participantIds, ['me', 'bikash', 'sita']);
  assert.equal(sum(d.splits), 300000);
  assert.equal(d.date, '2026-12-06');
  const bad = buildDraft(p, ctx, { groupId: 'flat', picks: {}, participantIds: ['me', 'rahul'] });
  assert.ok(bad.errors.some((e) => /Not in Flat 4B/.test(e)));
});

test('unnamed friends must be picked; manual participant list fixes it', () => {
  const p = parse('I paid Rs. 800 for coffee for me and two friends.');
  assert.ok(buildDraft(p, ctx, { groupId: null, picks: {} }).errors.some((e) => /without a name/.test(e)));
  const d = buildDraft(p, ctx, { groupId: null, picks: {}, participantIds: ['me', 'rahul', 'bikash'] });
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.splits.map((s) => s.amount), [26667, 26667, 26666]);
});

test('draft validation: missing / bad amounts', () => {
  const { calls, deps } = spy();
  const d = buildDraft(parse('lunch with Rahul'), ctx, { groupId: null, picks: {} });
  assert.ok(d.errors.some((e) => /How much/.test(e)));
  assert.throws(() => confirmDraft(d, ctx, deps));
  const forged = { ...buildDraft(parse('lunch Rs 100 with Rahul'), ctx, { groupId: null, picks: {} }) };
  assert.deepEqual(forged.errors, []);
  assert.throws(() => confirmDraft({ ...forged, splits: [{ userId: 'me', amount: 50 }] }, ctx, deps), /add up/);
  assert.throws(() => confirmDraft({ ...forged, splits: [{ userId: 'stranger', amount: 10000 }] }, ctx, deps), /group or friend/);
  const exact = buildDraft(parse('Dinner total Rs 1,000. Rahul owes Rs 700 and I had Rs 400'), ctx, { groupId: null, picks: {} });
  assert.ok(exact.errors.some((e) => /add up/.test(e)));
  assert.equal(calls.saved.length, 0); // nothing saved by any of the above
});

test('foreign currency converts into the group currency without losing a cent', () => {
  const d = buildDraft(parse('Dinner $10 with Rahul and Sita, I paid'), ctx, { groupId: 'trip', picks: {} });
  const { deps } = spy();
  const e = confirmDraft(d, ctx, deps);
  assert.equal(e.currency, 'NPR');
  assert.equal(e.originalCurrency, 'USD');
  assert.equal(sum(e.splits), e.amount);
  assert.equal(sum(e.payers), e.amount);
});

test('stated exact amounts that cover the bill keep the unpriced payer out of the split', () => {
  const d = buildDraft(parse('Rahul paid Rs 900 for momo. Sita owes Rs 300 and I owe Rs 600'), ctx, { groupId: 'trip', picks: {} });
  assert.deepEqual(d.errors, []);
  assert.equal(d.mode, 'exact');
  assert.equal(d.payerId, 'rahul');
  assert.equal(d.fallback, null);
  assert.deepEqual(Object.fromEntries(d.splits.filter((s) => s.amount).map((s) => [s.userId, s.amount])), { sita: 30000, me: 60000 });
  const e = confirmDraft(d, ctx, spy().deps);
  assert.deepEqual(e.payers, [{ userId: 'rahul', amount: 90000 }]);
  // amounts that don't cover everyone: equal split, flagged prominently
  const partial = buildDraft(parse('Dinner Rs 900 with Rahul and Sita. Rahul owes Rs 300'), ctx, { groupId: 'trip', picks: {} });
  assert.equal(partial.mode, 'equal');
  assert.match(partial.fallback ?? '', /Not everyone has an amount/);
});

test('Edit Split hand-off writes nothing and waits for pending guests', () => {
  const { calls } = spy();
  const p = parse('Pizza Rs 900 with Zed, I paid');
  const withGuest = buildDraft(p, ctx, { groupId: 'trip', picks: { Zed: 'guest' } });
  assert.equal(draftToPrefill(withGuest, 'me'), null); // no guest is created behind the user's back
  const d = buildDraft(p, ctx, { groupId: null, picks: { Zed: 'rahul' } });
  const pf = draftToPrefill(d, 'me');
  assert.ok(pf);
  assert.deepEqual(pf.friendIds, ['rahul']);
  assert.equal(pf.amount, 90000);
  assert.deepEqual([calls.saved.length, calls.guests.length, calls.members.length], [0, 0, 0]);
});

test('QA: a new guest payer outside the participants can be confirmed in a group', () => {
  const d = buildDraft(parse('Zed paid Rs 900 for dinner. Rahul owes Rs 300 and I owe Rs 600'), ctx, { groupId: 'trip', picks: { Zed: 'guest' } });
  assert.deepEqual(d.errors, []);
  const { calls, deps } = spy();
  confirmDraft(d, ctx, deps);
  assert.deepEqual(calls.guests, ['Zed']);
  assert.equal(calls.saved[0].payers[0].userId, 'g1');
});

test('QA: exact amounts without a currency word are used', () => {
  const d = buildDraft(parse('Rahul paid 900 for momo. Sita owes 300 and I owe 600'), ctx, { groupId: null, picks: { Sita: 'sita' } });
  assert.equal(d.mode, 'exact');
  assert.deepEqual(d.splits.map((s) => [s.userId, s.amount]).sort(), [['me', 60000], ['sita', 30000]]);
});

test('QA: lakh, "each", the k cap and non-ASCII names', () => {
  const { calls, deps } = spy();
  confirmDraft(buildDraft(parse('Dinner Rs 2 lakh with Rahul'), ctx, { groupId: null, picks: {} }), ctx, deps);
  assert.equal(calls.saved[0].amount, 20000000);
  assert.equal(parse('Rs 1.5 crore flat with Rahul').amount, 1500000000);
  assert.equal(buildDraft(parse('I paid Rs 300 each for lunch with Rahul and Sita'), ctx, { groupId: null, picks: { Sita: 'sita' } }).amount, 90000);
  assert.equal(parse('Rs 9000000000k lunch with Rahul').amount, null);
  const withJose = { ...ctx, users: [...users, u('jose', 'José Pérez')] };
  const p = parseExpenseText('Lunch with José for $40', { now: NOW, knownNames: withJose.users.map((x) => x.name) });
  assert.deepEqual(p.participants, ['José']);
  assert.equal(resolveName('José', withJose.users, 'me').status, 'unique');
  assert.deepEqual(parse('Lunch with Zoë Rs 500').participants, ['Zoë']);
});

test('QA: an impossible calendar date is not used', () => {
  assert.equal(parse('Rs 500 lunch with Rahul on 2026-02-31').date, '2026-12-07');
});

test('QA: Edit Split keeps me out when the draft left me out', () => {
  const d = buildDraft(parse('Rahul paid Rs. 1,200 for lunch for Rahul and Sita'), ctx, { groupId: null, picks: { Sita: 'sita' }, participantIds: ['rahul', 'sita'] });
  assert.equal(draftToPrefill(d, 'me')!.included!.me, false);
});

test('opened from a friend: a draft that names nobody includes that friend', () => {
  const d = buildDraft(parse('Lunch Rs 600, I paid'), ctx, { groupId: null, picks: {}, friendId: 'rahul' });
  assert.deepEqual(d.participantIds.sort(), ['me', 'rahul']);
  assert.deepEqual(draftToPrefill(d, 'me')?.friendIds, ['rahul']);
  // a named person still wins over the friend context
  assert.ok(!buildDraft(parse('Lunch Rs 600 with Bikash, I paid'), ctx, { groupId: null, picks: {}, friendId: 'rahul' }).participantIds.includes('rahul'));
});

test('speech: "I owe him 300" and "split 60 40" become drafts that add up', () => {
  // Rahul paid the whole 300, all of it is my part
  let d = buildDraft(parse('i owe him three hundred for lunch with rahul'), ctx, { groupId: null, picks: {} });
  assert.deepEqual(d.errors, []);
  assert.equal(d.payerId, 'rahul');
  assert.equal(d.mode, 'exact');
  assert.deepEqual(d.splits.filter((s) => s.amount > 0), [{ userId: 'me', amount: 30000 }]);
  const { calls, deps } = spy();
  const e = confirmDraft(d, ctx, deps);
  assert.equal(calls.saved.length, 1);
  assert.deepEqual(e.payers, [{ userId: 'rahul', amount: 30000 }]);
  assert.deepEqual(e.splits, [{ userId: 'me', amount: 30000 }]);
  // 60:40 of 2000
  d = buildDraft(parse('dinner two thousand with rahul split sixty forty'), ctx, { groupId: null, picks: {} });
  assert.deepEqual(d.errors, []);
  assert.equal(d.mode, 'shares');
  assert.deepEqual(d.splits, [{ userId: 'me', amount: 120000 }, { userId: 'rahul', amount: 80000 }]);
  // a misheard name resolves to the friend ("rahool" -> Rahul)
  d = buildDraft(parse('momo five hundred with rahool'), ctx, { groupId: null, picks: {} });
  assert.deepEqual(d.participantIds, ['me', 'rahul']);
});
