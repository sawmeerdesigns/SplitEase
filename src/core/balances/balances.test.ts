/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendBalances, groupTransfers } from './balances.ts';
import { fxRate } from '../money/currency.ts';
import { convertAmount } from '../splitting/splitCalculator.ts';
import type { Expense, Group, Settlement } from '../types/index.ts';

const exp = (id: string, groupId: string | null, currency: Expense['currency'], payer: string, splits: [string, number][], deletedAt?: string): Expense => {
  const amount = splits.reduce((a, [, v]) => a + v, 0);
  return {
    id, groupId, description: id, category: 'general', amount, currency, originalAmount: amount, originalCurrency: currency, exchangeRate: 1,
    payers: [{ userId: payer, amount }], splits: splits.map(([userId, a]) => ({ userId, amount: a })), splitMode: 'exact', splitInputs: [],
    date: '2026-01-01T00:00:00Z', notes: '', receiptUri: null, recurring: 'none', comments: [], createdBy: payer, deletedAt,
  };
};
const group = (id: string, currency: Group['currency'], simplifyDebts = true): Group =>
  ({ id, name: id, emoji: '', color: '', memberIds: ['me', 'a', 'b'], currency, simplifyDebts, createdAt: '' });

test('friend rollup converts each group line into the display currency', () => {
  const groups = [group('npr', 'NPR'), group('inr', 'INR')];
  const expenses = [
    exp('e1', 'npr', 'NPR', 'me', [['me', 1000], ['a', 1000]]), // a owes me Rs 10
    exp('e2', 'inr', 'INR', 'a', [['me', 500], ['a', 500]]), //   I owe a ₹5
    exp('e3', null, 'USD', 'me', [['me', 100], ['a', 100]]), //   a owes me $1 (non-group)
    exp('e4', 'npr', 'NPR', 'me', [['me', 5], ['a', 99999]], '2026-01-02'), // deleted: ignored
  ];
  const fb = friendBalances({ expenses, settlements: [] }, groups, 'me', 'NPR');
  assert.deepEqual(fb.a.lines, [
    { groupId: 'npr', amount: 1000, currency: 'NPR' },
    { groupId: 'inr', amount: -500, currency: 'INR' },
    { groupId: null, amount: 100, currency: 'USD' },
  ]);
  assert.equal(fb.a.total, 1000 + convertAmount(-500, fxRate('INR', 'NPR')) + convertAmount(100, fxRate('USD', 'NPR')));
});

test('settlement in a group clears that line only', () => {
  const groups = [group('g', 'NPR', false)];
  const expenses = [exp('e1', 'g', 'NPR', 'me', [['me', 300], ['a', 300], ['b', 300]])];
  const settlements: Settlement[] = [{ id: 's', groupId: 'g', fromId: 'a', toId: 'me', amount: 300, currency: 'NPR', method: 'Cash', date: '' }];
  const fb = friendBalances({ expenses, settlements }, groups, 'me', 'NPR');
  assert.equal(fb.a, undefined);
  assert.equal(fb.b.total, 300);
  assert.deepEqual(groupTransfers({ expenses, settlements }, groups[0]), [{ from: 'b', to: 'me', amount: 300 }]);
});

test('pending and rejected settlements do not move balances; confirmed and legacy ones do', () => {
  const groups = [group('g', 'NPR', false)];
  const expenses = [exp('e1', 'g', 'NPR', 'me', [['me', 300], ['a', 300], ['b', 300]])];
  const base = { groupId: 'g', toId: 'me', currency: 'NPR' as const, method: 'Cash' as const, date: '' };
  const settlements: Settlement[] = [
    { ...base, id: 's1', fromId: 'a', amount: 300, status: 'pending' },
    { ...base, id: 's2', fromId: 'b', amount: 300, status: 'rejected' },
  ];
  assert.deepEqual(groupTransfers({ expenses, settlements }, groups[0]), [{ from: 'a', to: 'me', amount: 300 }, { from: 'b', to: 'me', amount: 300 }]);
  settlements.push({ ...base, id: 's3', fromId: 'a', amount: 300, status: 'confirmed' }, { ...base, id: 's4', fromId: 'b', amount: 100 }); // s4: legacy, no status
  assert.deepEqual(groupTransfers({ expenses, settlements }, groups[0]), [{ from: 'b', to: 'me', amount: 200 }]);
});

test('guests take part in balances and debt simplification like anyone else', () => {
  const g: Group = { ...group('g', 'NPR'), memberIds: ['me', 'a', 'guest'] };
  // guest paid 900 for all three; a paid 300 for me alone.
  const expenses = [exp('e1', 'g', 'NPR', 'guest', [['me', 300], ['a', 300], ['guest', 300]]), exp('e2', 'g', 'NPR', 'a', [['me', 300]])];
  const t = groupTransfers({ expenses, settlements: [] }, g);
  assert.deepEqual(t, [{ from: 'me', to: 'guest', amount: 600 }]); // a's two debts cancel out: one transfer instead of two
  const fb = friendBalances({ expenses, settlements: [{ id: 's', groupId: 'g', fromId: 'me', toId: 'guest', amount: 600, currency: 'NPR', method: 'Cash', date: '', status: 'confirmed' }] }, [g], 'me', 'NPR');
  assert.equal(fb.guest, undefined);
});
