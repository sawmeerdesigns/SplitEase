/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRejection, membersToPush, mergeExpenses, mergeRows } from './syncMerge.ts';
import type { Comment, Expense } from '../types/index.ts';

const c = (id: string): Comment => ({ id, userId: 'me', text: id, at: '2026-01-01T00:00:00Z' });
const e = (id: string, desc: string, comments: Comment[] = []) =>
  ({ id, description: desc, comments } as unknown as Expense);

test('mergeRows: server wins unless the row is dirty; dirty local-only rows survive', () => {
  const out = mergeRows([{ id: 'a', v: 'srv' }, { id: 'b', v: 'srv' }], [{ id: 'b', v: 'local' }, { id: 'n', v: 'new' }], new Set(['b', 'n']));
  assert.deepEqual(out, [{ id: 'b', v: 'local' }, { id: 'n', v: 'new' }, { id: 'a', v: 'srv' }]);
});

test('R1: comment added during an in-flight sync survives the pull and stays dirty', () => {
  const server = [e('x', 'Dinner', [c('old')])]; // fetched before the comment existed
  const local = [e('x', 'Dinner', [c('old'), c('new')])]; // user commented mid-sync
  const dirty = new Set(['new']); // only the comment id is dirty, not the expense
  const [merged] = mergeExpenses(server, local, dirty);
  assert.deepEqual(merged.comments.map((k) => k.id), ['old', 'new']);
});

test('already-synced comments are not duplicated, and other server fields still win', () => {
  const server = [e('x', 'Dinner (edited by Priya)', [c('old'), c('new')])];
  const local = [e('x', 'Dinner', [c('old'), c('new')])];
  const [merged] = mergeExpenses(server, local, new Set(['new']));
  assert.equal(merged.description, 'Dinner (edited by Priya)');
  assert.deepEqual(merged.comments.map((k) => k.id), ['old', 'new']);
});

test('non-dirty local comments are dropped in favour of the server (e.g. deleted remotely)', () => {
  const [merged] = mergeExpenses([e('x', 'D', [])], [e('x', 'D', [c('gone')])], new Set());
  assert.deepEqual(merged.comments, []);
});

test('rejection = roll back; network or server hiccup = keep and retry', () => {
  for (const err of [{ code: '42501' }, { code: 'P0001' }, { code: '23503' }, { code: 'PGRST204' }, { statusCode: '403' }, { status: 400 }])
    assert.equal(isRejection(err), true, JSON.stringify(err));
  for (const err of [new TypeError('Network request failed'), { code: '57014' }, { status: 503 }, { status: 429 }, { status: 408 }, null, 'boom'])
    assert.equal(isRejection(err), false, JSON.stringify(err));
});

test('rolled-back rows: once no longer dirty, the pull replaces them with the server copy or drops them', () => {
  const server = [e('kept', 'server version')];
  const local = [e('kept', 'rejected edit'), e('new', 'rejected insert')];
  assert.deepEqual(mergeExpenses(server, local, new Set()).map((x) => x.description), ['server version']);
});

test('membersToPush: a stale cached member removed on the server is never re-pushed', () => {
  // Device B cached the group with C and toggled Simplify Debts (group dirty); the creator then removed C.
  const stale = { memberIds: ['a', 'b', 'c'] }; // pulled copy: nothing added on this device
  assert.deepEqual(membersToPush(stale, () => false), { users: [], guestIds: [] });
});

test('membersToPush: only members added locally, split into accounts and guests; removed-again ones dropped', () => {
  const g = { memberIds: ['a', 'b', 'g1'], pendingMemberIds: ['b', 'g1', 'x'] }; // x added then removed locally
  assert.deepEqual(membersToPush(g, (id) => id.startsWith('g')), { users: ['b'], guestIds: ['g1'] });
});
