/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendBalances, groupTransfers } from './balances.ts';
import { fxRate } from './currency.ts';
import { convertAmount } from './splitCalculator.ts';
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
