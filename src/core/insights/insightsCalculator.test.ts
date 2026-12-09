/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currenciesIn, insightsFor, totalsByCurrency } from './insightsCalculator.ts';
import { friendBalances } from '../balances/balances.ts';
import { fxRate } from '../money/currency.ts';
import { convertAmount } from '../splitting/splitCalculator.ts';
import type { Expense, Group, Settlement } from '../types/index.ts';

const exp = (id: string, groupId: string | null, currency: Expense['currency'], payer: string, splits: [string, number][], date = '2026-11-15T12:00:00', extra: Partial<Expense> = {}): Expense => {
  const amount = splits.reduce((a, [, v]) => a + v, 0);
  return {
    id, groupId, description: id, category: 'food', amount, currency, originalAmount: amount, originalCurrency: currency, exchangeRate: 1,
    payers: [{ userId: payer, amount }], splits: splits.map(([userId, a]) => ({ userId, amount: a })), splitMode: 'exact', splitInputs: [],
    date, notes: '', receiptUri: null, recurring: 'none', comments: [], createdBy: payer, ...extra,
  };
};
const group = (id: string, currency: Group['currency']): Group => ({ id, name: id, emoji: '', color: '', memberIds: ['me', 'a', 'b'], currency, simplifyDebts: false, createdAt: '' });
const now = new Date(2026, 11, 7); // 7 Dec 2026, local
const groups = [group('npr', 'NPR'), group('usd', 'USD')];
const expenses = [
  exp('e1', 'npr', 'NPR', 'me', [['me', 1000], ['a', 2000]]),
  exp('e2', 'npr', 'NPR', 'a', [['a', 700], ['b', 300]]), // I'm not in it: counts for the group total only
  exp('e3', 'usd', 'USD', 'a', [['me', 333], ['a', 334]], '2026-12-01T10:00:00', { category: 'travel' }),
  exp('e4', 'npr', 'NPR', 'me', [['me', 99999]], '2026-12-02T10:00:00', { deletedAt: '2026-12-03' }),
  exp('e5', null, 'NPR', 'b', [['me', 250], ['b', 250]], '2026-06-01T10:00:00'), // older than 6 months: not in monthly
];
const settlements: Settlement[] = [
  { id: 's1', groupId: 'npr', fromId: 'a', toId: 'me', amount: 500, currency: 'NPR', method: 'Cash', date: '2026-12-05', status: 'confirmed' },
  { id: 's2', groupId: 'usd', fromId: 'me', toId: 'a', amount: 100, currency: 'USD', method: 'Cash', date: '2026-12-06', status: 'pending' },
];
const d = { expenses, settlements, groups };

test('currencies are listed most-used first, deleted expenses ignored', () => {
  assert.deepEqual(currenciesIn(d), ['NPR', 'USD']);
});

test('one currency never mixes in another', () => {
  const r = insightsFor(d, 'me', 'NPR', { now });
  assert.equal(r.yourShare, 1000 + 250);
  assert.equal(r.youPaid, 3000);
  assert.deepEqual(r.byCategory, { food: 1250 });
  assert.deepEqual(r.monthly.map((m) => m.value), [0, 0, 0, 0, 1000, 0]); // Jul..Dec; e5 (June) is outside
  assert.deepEqual(r.monthly.map((m) => m.month), [6, 7, 8, 9, 10, 11]);
  assert.deepEqual(r.byGroup, [{ groupId: 'npr', value: 4000 }, { groupId: null, value: 500 }]);
  assert.deepEqual(r.byPerson, [{ userId: 'a', value: 2700 }, { userId: 'me', value: 1250 }, { userId: 'b', value: 550 }]);
  // a owed 2000, paid 500 back -> 1500 owed to me; I owe b 250 (non-group). USD debt is not here.
  assert.equal(r.owedToYou, 1500);
  assert.equal(r.youOwe, 250);
  assert.deepEqual(r.settlements.map((s) => s.id), ['s1']);
});

test('USD view has its own figures', () => {
  const r = insightsFor(d, 'me', 'USD', { now });
  assert.equal(r.yourShare, 333);
  assert.equal(r.youPaid, 0);
  assert.deepEqual(r.byCategory, { travel: 333 });
  assert.equal(r.monthly[5].value, 333);
  assert.equal(r.youOwe, 333); // the pending payment does not reduce the debt
  assert.deepEqual(r.settlements.map((s) => s.id), ['s2']);
});

test('explicit conversion adds other currencies at the reference rate, integers only', () => {
  const r = insightsFor(d, 'me', 'NPR', { now, convert: true });
  const usd = convertAmount(333, fxRate('USD', 'NPR'));
  assert.ok(r.converted);
  assert.equal(r.yourShare, 1250 + usd);
  assert.ok(Number.isInteger(r.yourShare));
  assert.equal(r.youOwe, 250 + usd);
  assert.deepEqual(r.settlements.map((s) => s.id), ['s2', 's1']);
});

test('totals by currency keep each currency apart', () => {
  const t = totalsByCurrency(friendBalances(d, groups, 'me', 'NPR'));
  assert.deepEqual(t, [
    { currency: 'NPR', owed: 1500, owe: 250, net: 1250 },
    { currency: 'USD', owed: 0, owe: 333, net: -333 },
  ]);
});
