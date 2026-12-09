/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkGuestLocally } from './guestLink.ts';
import type { Expense, Settlement } from '../types/index.ts';

const exp = (id: string, payers: [string, number][], splits: [string, number][]): Expense => ({
  id, groupId: 'g', description: id, category: 'general', amount: 900, currency: 'NPR', originalAmount: 900, originalCurrency: 'NPR', exchangeRate: 1,
  payers: payers.map(([userId, amount]) => ({ userId, amount })), splits: splits.map(([userId, amount]) => ({ userId, amount })),
  splitMode: 'exact', splitInputs: splits.map(([userId, value]) => ({ userId, value, included: true })), date: '', notes: '', receiptUri: null,
  recurring: 'none', comments: [], createdBy: 'me',
});
const st = (id: string, fromId: string, toId: string): Settlement => ({ id, groupId: 'g', fromId, toId, amount: 100, currency: 'NPR', method: 'Cash', date: '', status: 'confirmed' });

test('linking moves every reference, merges shares exactly, drops self-payments', () => {
  const d = {
    groups: [{ id: 'g', memberIds: ['me', 'guest', 'acct'] }, { id: 'h', memberIds: ['me'] }],
    expenses: [exp('e1', [['guest', 900]], [['me', 300], ['guest', 300], ['acct', 300]]), exp('e2', [['me', 900]], [['me', 900]])],
    settlements: [st('s1', 'guest', 'acct'), st('s2', 'guest', 'me'), st('s3', 'me', 'acct')],
    activity: [{ id: 'a', text: '@{me} added "x" for @{guest} and @{guest}' }],
  };
  const r = linkGuestLocally(d, 'guest', 'acct');
  assert.deepEqual(r.groups[0].memberIds, ['me', 'acct']);
  assert.equal(r.groups[1], d.groups[1]);
  const e1 = r.expenses[0];
  assert.deepEqual(e1.payers, [{ userId: 'acct', amount: 900 }]);
  assert.deepEqual(e1.splits, [{ userId: 'me', amount: 300 }, { userId: 'acct', amount: 600 }]);
  assert.equal(e1.splits.reduce((a, s) => a + s.amount, 0), e1.amount);
  assert.deepEqual(e1.splitInputs.map((x) => x.userId), ['me', 'acct']);
  assert.equal(r.expenses[1], d.expenses[1]);
  assert.deepEqual(r.settlements.map((s) => [s.id, s.fromId, s.toId]), [['s2', 'acct', 'me'], ['s3', 'me', 'acct']]);
  assert.equal(r.activity[0].text, '@{me} added "x" for @{acct} and @{acct}');
  assert.deepEqual(r.changed.sort(), ['e1', 'g']);
});

test('a confirmed payment to the guest becomes pending for the linked account (it never confirmed it)', () => {
  const d = {
    groups: [], expenses: [], activity: [],
    settlements: [
      { ...st('byDebtor', 'debtor', 'guest'), createdBy: 'debtor', confirmedAt: 'x' },
      { ...st('byAcct', 'debtor', 'guest'), createdBy: 'acct', confirmedAt: 'x' },
      { ...st('fromGuest', 'guest', 'other'), createdBy: 'other' },
    ],
  };
  const r = linkGuestLocally(d, 'guest', 'acct');
  assert.deepEqual(r.settlements.map((s) => [s.id, s.toId, s.status, s.confirmedAt]), [
    ['byDebtor', 'acct', 'pending', undefined],
    ['byAcct', 'acct', 'confirmed', 'x'],
    ['fromGuest', 'other', 'confirmed', undefined],
  ]);
  assert.deepEqual(r.settlements.map((s) => s.fromId), ['debtor', 'debtor', 'acct']);
});

test('linking moves item assignments too; portions add when both had the item', () => {
  const e = { ...exp('e1', [['me', 900]], [['guest', 600], ['acct', 300]]), splitMode: 'items' as const,
    itemSplit: { items: [
      { id: 'i1', name: 'Momo', quantity: 1, price: 600, assignees: [{ userId: 'guest', weight: 1 }, { userId: 'acct', weight: 1 }] },
      { id: 'i2', name: 'Tea', quantity: 1, price: 300, assignees: [{ userId: 'guest', weight: 2 }] },
    ], tax: 0, serviceCharge: 0, discount: 0, allocation: 'proportional' as const, manualExtras: [] } };
  const r = linkGuestLocally({ groups: [], expenses: [e], settlements: [], activity: [] }, 'guest', 'acct');
  assert.deepEqual(r.expenses[0].itemSplit!.items.map((i) => i.assignees), [[{ userId: 'acct', weight: 2 }], [{ userId: 'acct', weight: 2 }]]);
});
