/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupOwner, importBackup, parseBackup, type Backup } from './backupImport.ts';
import { groupBalances } from '../balances/balances.ts';
import type { Expense } from '../types/index.ts';

const e = (over: Partial<Expense>): Expense => ({
  id: 'e', groupId: 'g', description: 'Dinner', category: 'food', amount: 30000, currency: 'NPR', originalAmount: 30000, originalCurrency: 'NPR', exchangeRate: 1,
  payers: [{ userId: 'a', amount: 30000 }], splits: [{ userId: 'a', amount: 10000 }, { userId: 'f', amount: 10000 }, { userId: 'old', amount: 10000 }],
  splitMode: 'equal', splitInputs: [], date: '2026-12-12T10:00:00Z', notes: '', receiptUri: 'https://signed', recurring: 'none',
  comments: [{ id: 'c', userId: 'f', text: 'hi', at: '' }], createdBy: 'a', ...over,
});
// Account "a" (Sameer) with registered friend f, guest k, and "old" who has left group g
const backup: Backup = {
  users: [
    { id: 'a', name: 'Sameer', email: 'sameer@old.test', color: '' },
    { id: 'f', name: 'Priya', email: 'p@x.test', color: '' },
    { id: 'k', name: 'Kiran', email: '', color: '', guest: { createdBy: 'a', note: '' } },
    { id: 'old', name: 'Old Mate', email: 'o@x.test', color: '' },
  ],
  groups: [{ id: 'g', name: 'Flat', emoji: '', color: '', memberIds: ['a', 'f'], currency: 'NPR', simplifyDebts: true, createdAt: '', createdBy: 'f', photo: 'https://signed' }],
  expenses: [
    e({}),
    e({ id: 'gone', deletedAt: '2026-12-12' }),
    e({ id: 'solo', groupId: null, payers: [{ userId: 'k', amount: 5000 }], splits: [{ userId: 'a', amount: 5000 }] }),
    e({ id: 'notmine', groupId: null, payers: [{ userId: 'f', amount: 5000 }], splits: [{ userId: 'k', amount: 5000 }] }),
  ],
  settlements: [
    { id: 's', groupId: 'g', fromId: 'f', toId: 'a', amount: 5000, currency: 'NPR', method: 'Cash', date: '2026-12-12', status: 'pending', createdBy: 'f' },
    { id: 'r', groupId: null, fromId: 'a', toId: 'k', amount: 100, currency: 'NPR', method: 'Cash', date: '2026-12-12', status: 'rejected' },
  ],
};
let n = 0;
const run = () => importBackup(backup, 'B', { newId: () => `n${++n}`, colorFor: () => '#000', note: 'Imported' });

test('parseBackup refuses files that are not a backup', () => {
  assert.throws(() => parseBackup('nope'), /isn’t JSON/);
  assert.throws(() => parseBackup('{"users":[]}'), /isn’t a fracX backup/);
  assert.equal(parseBackup(JSON.stringify(backup)).groups.length, 1);
});

test('the owner is meId, else whoever created most', () => {
  assert.equal(backupOwner(backup), 'a');
  assert.equal(backupOwner({ ...backup, meId: 'f' }), 'f');
});

test('the owner becomes the importing account; everyone else a new guest of it', () => {
  const r = run();
  assert.deepEqual(r.guests.map((g) => [g.name, g.guest?.createdBy, g.email]).sort(), [['Kiran', 'B', ''], ['Old Mate', 'B', ''], ['Priya', 'B', '']]);
  const g = r.groups[0];
  assert.equal(g.createdBy, 'B');
  assert.equal(g.photo, undefined);
  assert.notEqual(g.id, 'g');
  // "Old Mate" left the group but is on a bill: back in as a member, or the server refuses the bill
  assert.equal(g.memberIds.length, 3); // you, Priya, Old Mate (Kiran is only in non-group bills)
  assert.ok(g.memberIds.includes('B'));
});

test('deleted bills, bills without you and rejected payments are left out; balances survive', () => {
  const r = run();
  assert.equal(r.expenses.length, 2);
  for (const x of r.expenses) {
    assert.equal(x.createdBy, 'B');
    assert.equal(x.receiptUri, null);
    assert.deepEqual(x.comments, []);
  }
  assert.equal(r.settlements.length, 1);
  assert.equal(r.settlements[0].status, 'confirmed');
  assert.equal(r.settlements[0].toId, 'B');
  // You paid 300 for 3, Priya then paid you 50: you're owed 150, same as before the move
  const net = groupBalances({ expenses: r.expenses, settlements: r.settlements }, r.groups[0].id);
  assert.equal(net.B, 15000);
});

test('your own row in someone else\'s backup (same email) maps to you', () => {
  const r = importBackup({ ...backup, meId: 'f' }, 'B', { newId: () => `m${++n}`, colorFor: () => '', note: '', myEmail: 'SAMEER@old.test' });
  assert.ok(!r.guests.some((g) => g.name === 'Sameer'));
});
