/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PREFS, notificationHref, parsePrefs, prefKey, visibleNotifications } from './notifications.ts';
import type { AppNotification } from '../types/index.ts';

const n = (id: string, type: string, at: string, extra: Partial<AppNotification> = {}): AppNotification => ({ id, type, title: id, message: '', at, ...extra });

test('pref keys match the server trigger', () => {
  assert.equal(prefKey('expense_created'), 'expenses');
  assert.equal(prefKey('expense_deleted'), 'expenses');
  assert.equal(prefKey('member_removed'), 'groups');
  assert.equal(prefKey('settlement_reported'), 'payments');
  assert.equal(prefKey('something_else'), null);
});

test('muted kinds are hidden, unknown kinds always show, newest first', () => {
  const ns = [n('a', 'expense_created', '2026-01-01'), n('b', 'member_added', '2026-01-03'), n('c', 'other', '2026-01-02')];
  assert.deepEqual(visibleNotifications(ns, DEFAULT_PREFS).map((x) => x.id), ['b', 'c', 'a']);
  assert.deepEqual(visibleNotifications(ns, { ...DEFAULT_PREFS, expenses: false, groups: false }).map((x) => x.id), ['c']);
});

test('links only to what can be opened', () => {
  const has = { expense: (id: string) => id === 'e1', group: (id: string) => id === 'g1' };
  assert.equal(notificationHref(n('x', 'settlement_reported', '', { settlementId: 's' }), has), '/payments');
  assert.equal(notificationHref(n('x', 'expense_created', '', { expenseId: 'e1', groupId: 'g1' }), has), '/expense/e1');
  assert.equal(notificationHref(n('x', 'expense_created', '', { expenseId: 'e9', groupId: 'g1' }), has), '/group/g1');
  assert.equal(notificationHref(n('x', 'expense_deleted', '', { expenseId: 'e1' }), has), null);
  assert.equal(notificationHref(n('x', 'member_added', '', { groupId: 'g1' }), has), '/group/g1');
  assert.equal(notificationHref(n('x', 'member_removed', '', { groupId: 'g1' }), has), null);
});

test('stored prefs are validated', () => {
  assert.deepEqual(parsePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(parsePrefs([false]), DEFAULT_PREFS);
  assert.deepEqual(parsePrefs({ expenses: false, groups: 'false', payments: 0 }), { expenses: false, groups: true, payments: true });
});
