/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expenseSettled, expenseSummaryText, localDate, sharedSummary } from './expenseSummary.ts';
import type { Expense, Settlement } from '../types/index.ts';

const e: Expense = {
  id: 'e1', groupId: 'g', description: 'Dinner at Moondance', category: 'food', amount: 90000, currency: 'NPR', originalAmount: 90000, originalCurrency: 'NPR', exchangeRate: 1,
  payers: [{ userId: 'me', amount: 90000 }], splits: [{ userId: 'me', amount: 30000 }, { userId: 'priya', amount: 30000 }, { userId: 'rohan', amount: 30000 }],
  splitMode: 'equal', splitInputs: [], date: '2026-12-01T18:30:00.000Z', notes: 'secret note', receiptUri: 'file:///r.jpg', recurring: 'none',
  comments: [{ id: 'c', userId: 'priya', text: 'private comment', at: '' }], createdBy: 'me',
};
const names: Record<string, string> = { me: 'Aarav Shrestha', priya: 'Priya Gurung', rohan: 'Rohan Mehta' };

test('text summary has every field, exact money, and nothing extra', () => {
  const t = expenseSummaryText(e, { group: { name: 'Pokhara Trip' }, name: (id) => names[id], settled: false, tzOffsetMin: 0 });
  assert.equal(t, [
    'Dinner at Moondance',
    'Group: Pokhara Trip',
    'Total: Rs. 900 NPR',
    'Date: 2026-12-01',
    'Paid by: Aarav Shrestha',
    'Participants: Aarav Shrestha, Priya Gurung, Rohan Mehta',
    '',
    'Shares:',
    '- Aarav Shrestha: Rs. 300',
    '- Priya Gurung: Rs. 300',
    '- Rohan Mehta: Rs. 300',
    '',
    'Who owes whom:',
    '- Priya Gurung owes Aarav Shrestha Rs. 300',
    '- Rohan Mehta owes Aarav Shrestha Rs. 300',
    '',
    'Status: Not settled yet',
    '',
    'Shared from SplitEase',
  ].join('\n'));
  for (const hidden of ['secret note', 'private comment', 'r.jpg', '@']) assert.ok(!t.includes(hidden), hidden);
});

test('multi-payer, foreign currency, unknown names, deleted, settled', () => {
  const x: Expense = {
    ...e, groupId: null, currency: 'USD', amount: 1001, originalAmount: 920, originalCurrency: 'EUR', deletedAt: '2026-12-02',
    payers: [{ userId: 'me', amount: 501 }, { userId: 'ghost', amount: 500 }], splits: [{ userId: 'me', amount: 501 }, { userId: 'ghost', amount: 500 }],
  };
  const t = expenseSummaryText(x, { group: null, name: (id) => names[id], settled: true, tzOffsetMin: 0 });
  assert.match(t, /^Dinner at Moondance \(deleted\)\nGroup: Non-group expense\nTotal: \$10\.01 USD \(entered as €9\.20 EUR\)/);
  assert.match(t, /Paid by: Aarav Shrestha \$5\.01, Someone \$5\n/);
  assert.match(t, /- Nobody owes anything for this expense/);
  assert.match(t, /Status: Settled up/);
});

test('settled: group balances zero for every participant', () => {
  const pay = (from: string, status: Settlement['status']): Settlement => ({ id: from, groupId: 'g', fromId: from, toId: 'me', amount: 30000, currency: 'NPR', method: 'Cash', date: '', status });
  assert.equal(expenseSettled({ expenses: [e], settlements: [] }, e), false);
  assert.equal(expenseSettled({ expenses: [e], settlements: [pay('priya', 'confirmed'), pay('rohan', 'pending')] }, e), false);
  assert.equal(expenseSettled({ expenses: [e], settlements: [pay('priya', 'confirmed'), pay('rohan', 'confirmed')] }, e), true);
});

test('settled: non-group looks at pairwise debts in the same currency only', () => {
  const solo: Expense = { ...e, groupId: null, splits: [{ userId: 'me', amount: 45000 }, { userId: 'priya', amount: 45000 }] };
  const other: Expense = { ...solo, id: 'e2', currency: 'USD', payers: [{ userId: 'priya', amount: 90000 }] }; // USD debt does not offset NPR
  const pay: Settlement = { id: 's', groupId: null, fromId: 'priya', toId: 'me', amount: 45000, currency: 'NPR', method: 'Cash', date: '', status: 'confirmed' };
  assert.equal(expenseSettled({ expenses: [solo, other], settlements: [] }, solo), false);
  assert.equal(expenseSettled({ expenses: [solo, other], settlements: [pay] }, solo), true);
});

test('dates are local calendar dates: 19:00 UTC is the next day in Nepal (+05:45)', () => {
  assert.equal(localDate('2026-12-01T19:00:00Z', 345), '2026-12-02');
  assert.equal(localDate('2026-12-01T19:00:00Z', -300), '2026-12-01');
  const x = { id: 'x', groupId: null, description: 'Late snack', amount: 100, currency: 'NPR', originalAmount: 100, originalCurrency: 'NPR', exchangeRate: 1,
    payers: [{ userId: 'a', amount: 100 }], splits: [{ userId: 'a', amount: 100 }], date: '2026-12-01T19:00:00Z' } as unknown as Expense;
  assert.match(expenseSummaryText(x, { name: () => 'A', settled: true, tzOffsetMin: 345 }), /^Date: 2026-12-02$/m);
});

test('shared summary is a names-only snapshot: no ids, emails, notes, comments or receipt', () => {
  const s = sharedSummary(e, { group: { name: 'Pokhara Trip' }, name: (id) => names[id], settled: false, category: 'Food & Drink', tzOffsetMin: 0 });
  assert.deepEqual(s, {
    title: 'Dinner at Moondance', category: 'Food & Drink', group: 'Pokhara Trip', date: '2026-12-01', currency: 'NPR', amount: 90000,
    paidBy: [{ name: 'Aarav Shrestha', amount: 90000 }],
    shares: [{ name: 'Aarav Shrestha', amount: 30000 }, { name: 'Priya Gurung', amount: 30000 }, { name: 'Rohan Mehta', amount: 30000 }],
    owes: [{ from: 'Priya Gurung', to: 'Aarav Shrestha', amount: 30000 }, { from: 'Rohan Mehta', to: 'Aarav Shrestha', amount: 30000 }],
    settled: false,
  });
  const json = JSON.stringify(s);
  for (const leak of ['secret note', 'private comment', 'r.jpg', 'priya"', '"me"']) assert.ok(!json.includes(leak), leak);
});
