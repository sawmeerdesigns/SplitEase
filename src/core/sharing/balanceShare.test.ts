/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanceShareText, friendShare, groupShare, personLines, sharePayees } from './balanceShare.ts';
import type { Expense, Group, User } from '../types/index.ts';

const users: User[] = [
  { id: 'me', name: 'Sameer', email: 'me@x.test', color: '' },
  { id: 'sarad', name: 'Sarad', email: 's@x.test', color: '' },
  { id: 'bash', name: 'Bashistha', email: 'b@x.test', color: '' },
];
const base = (over: Partial<Expense>): Expense => ({
  id: 'e', groupId: 'g', description: 'Dinner', category: 'food', amount: 0, currency: 'NPR', originalAmount: 0, originalCurrency: 'NPR', exchangeRate: 1,
  payers: [], splits: [], splitMode: 'exact', splitInputs: [], date: '2026-12-12T10:00:00Z', notes: 'private note', receiptUri: 'storage:x', recurring: 'none',
  comments: [], createdBy: 'me', ...over,
});
// 4 masala tea (Rs 200): me 2, Sarad 1, Bashistha 1; 1 thukpa (Rs 300) for Sarad; Rs 50 service, shared by what each had
const tea = base({
  amount: 55000, originalAmount: 55000, splitMode: 'items',
  payers: [{ userId: 'me', amount: 55000 }],
  splits: [{ userId: 'me', amount: 11000 }, { userId: 'sarad', amount: 38500 }, { userId: 'bash', amount: 5500 }],
  itemSplit: {
    items: [
      { id: 'i1', name: 'Masala Tea', quantity: 4, price: 20000, assignees: [{ userId: 'me', weight: 2 }, { userId: 'sarad', weight: 1 }, { userId: 'bash', weight: 1 }] },
      { id: 'i2', name: 'Thukpa', quantity: 1, price: 30000, assignees: [{ userId: 'sarad', weight: 1 }] },
    ],
    tax: 0, serviceCharge: 5000, discount: 0, allocation: 'proportional', manualExtras: [],
  },
});
const group: Group = { id: 'g', name: 'Chiya crew', emoji: '', color: '', memberIds: ['me', 'sarad', 'bash'], currency: 'NPR', simplifyDebts: true, createdAt: '' };

test('item bills list each person\'s portions, then their share of tax and service', () => {
  assert.deepEqual(personLines(tea, 'me'), {
    title: 'Dinner', date: '2026-12-12', amount: 11000,
    items: [{ name: 'Masala Tea', portions: '2 of 4', amount: 10000 }, { name: 'Service charge', portions: null, amount: 1000 }],
  });
  assert.deepEqual(personLines(tea, 'sarad')?.items.map((i) => [i.name, i.portions, i.amount]), [
    ['Masala Tea', '1 of 4', 5000], ['Thukpa', null, 30000], ['Service charge', null, 3500],
  ]);
  assert.equal(personLines(tea, 'nobody'), null);
});

test('group link: everyone\'s net, who pays whom, and no notes, receipts or ids', () => {
  const s = groupShare({ expenses: [tea], settlements: [] }, group, users, 'me');
  assert.equal(s.title, 'Chiya crew');
  assert.equal(s.sharer, 'Sameer');
  assert.deepEqual(s.people.map((p) => [p.name, p.net]), [['Sameer', 44000], ['Sarad', -38500], ['Bashistha', -5500]]);
  assert.deepEqual(s.transfers, [{ from: 'Sarad', to: 'Sameer', amount: 38500 }, { from: 'Bashistha', to: 'Sameer', amount: 5500 }]);
  const json = JSON.stringify(s);
  for (const secret of ['private note', 'storage:x', 'me@x.test', '"sarad"', '"bash"']) assert.ok(!json.includes(secret), secret);
});

test('receipts: only a number in the link, one per bill, and only when asked for', () => {
  const receipts: string[] = [];
  const s = groupShare({ expenses: [tea], settlements: [] }, group, users, 'me', receipts);
  assert.deepEqual(receipts, ['storage:x']);
  assert.deepEqual(s.people.map((p) => p.had[0]?.receipt), [0, 0, 0]);
  assert.ok(!JSON.stringify(s).includes('storage:'));
  assert.equal(groupShare({ expenses: [tea], settlements: [] }, group, users, 'me').people[0].had[0].receipt, undefined);
});

test('a confirmed payment moves the group balance; a pending one does not', () => {
  const paid = { id: 's1', groupId: 'g', fromId: 'bash', toId: 'me', amount: 5500, currency: 'NPR' as const, method: 'Cash' as const, date: '2026-12-12' };
  const s = groupShare({ expenses: [tea], settlements: [paid] }, group, users, 'me');
  assert.equal(s.people.find((p) => p.name === 'Bashistha')?.net, 0);
  const pending = groupShare({ expenses: [tea], settlements: [{ ...paid, status: 'pending' }] }, group, users, 'me');
  assert.equal(pending.people.find((p) => p.name === 'Bashistha')?.net, -5500);
});

test('friend link: the Friends-tab total, its group part, and every bill you were both in', () => {
  const solo = base({ id: 'solo', groupId: null, description: 'Momo', date: '2026-12-13T09:00:00Z', amount: 150000, originalAmount: 150000, payers: [{ userId: 'me', amount: 150000 }], splits: [{ userId: 'bash', amount: 150000 }] });
  const s = friendShare({ expenses: [tea, solo], settlements: [] }, [group], users, 'me', 'bash', 'NPR');
  assert.equal(s.title, 'Sameer and Bashistha');
  assert.deepEqual(s.transfers, [{ from: 'Bashistha', to: 'Sameer', amount: 155500 }]);
  assert.deepEqual(s.groups, [{ name: 'Chiya crew', amount: 5500, currency: 'NPR' }]);
  assert.deepEqual(s.people.map((p) => [p.name, p.net]), [['Sameer', 155500], ['Bashistha', -155500]]);
  assert.deepEqual(s.people[1].had.map((h) => [h.title, h.amount]), [['Momo', 150000], ['Dinner', 5500]]);
});

test('text fallback says who pays whom', () => {
  const s = groupShare({ expenses: [tea], settlements: [] }, group, users, 'me');
  assert.equal(balanceShareText(s, (v) => `Rs ${v / 100}`), 'Chiya crew\n\nSarad pays Sameer Rs 385\nBashistha pays Sameer Rs 55\n\nShared from fracX');
});

test('payees are the people the money goes to: their QR is the one to show', () => {
  const d = { expenses: [tea], settlements: [] };
  assert.deepEqual(sharePayees(d, [group], 'me', 'group', 'g', 'NPR'), ['me']);
  const bashPaid = base({ id: 'b', groupId: null, amount: 1000, originalAmount: 1000, payers: [{ userId: 'bash', amount: 1000 }], splits: [{ userId: 'me', amount: 1000 }] });
  assert.deepEqual(sharePayees({ expenses: [bashPaid], settlements: [] }, [], 'me', 'friend', 'bash', 'NPR'), ['bash']);
  assert.deepEqual(sharePayees({ expenses: [], settlements: [] }, [], 'me', 'friend', 'bash', 'NPR'), []);
});

test('links show only the bills behind what is still owed, not everything from the start', () => {
  const bill = (id: string, day: string, amt: number) => base({ id, groupId: null, description: id, date: `2026-12-${day}T09:00:00Z`, amount: amt, originalAmount: amt, payers: [{ userId: 'me', amount: amt }], splits: [{ userId: 'bash', amount: amt }] });
  const paid = { id: 's', groupId: null, fromId: 'bash', toId: 'me', amount: 1000, currency: 'NPR' as const, method: 'Cash' as const, date: '2026-12-11' };
  const d = { expenses: [bill('Old', '10', 1000), bill('Lunch', '12', 400), bill('Taxi', '13', 300)], settlements: [paid] };
  const s = friendShare(d, [], users, 'me', 'bash', 'NPR');
  assert.equal(s.people[1].net, -700);
  assert.deepEqual(s.people[1].had.map((h) => h.title), ['Taxi', 'Lunch']);
  // a part payment leaves the newest bills open; settled shows none
  assert.deepEqual(friendShare({ ...d, settlements: [{ ...paid, amount: 1500 }] }, [], users, 'me', 'bash', 'NPR').people[1].had.map((h) => h.title), ['Taxi']);
  assert.deepEqual(friendShare({ ...d, settlements: [{ ...paid, amount: 1700 }] }, [], users, 'me', 'bash', 'NPR').people[1].had, []);
  // group link: same rule per person
  const g = groupShare({ expenses: [tea], settlements: [{ ...paid, groupId: 'g', amount: 5500 }] }, group, users, 'me');
  assert.deepEqual(g.people.map((p) => [p.name, p.had.length]), [['Sameer', 1], ['Sarad', 1], ['Bashistha', 0]]);
});
