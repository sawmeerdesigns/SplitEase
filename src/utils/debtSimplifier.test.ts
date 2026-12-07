/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netBalances, pairwiseDebts, simplifyDebts } from './debtSimplifier.ts';
import type { Transfer } from '../types/index.ts';

const S = (userId: string, amount: number) => ({ userId, amount });
const apply = (bal: Record<string, number>, ts: Transfer[]) => {
  const b = { ...bal };
  for (const t of ts) { b[t.from] += t.amount; b[t.to] -= t.amount; }
  return b;
};

const expenses = [
  { payers: [S('a', 3000)], splits: [S('a', 1000), S('b', 1000), S('c', 1000)] },
  { payers: [S('b', 1500), S('c', 500)], splits: [S('a', 667), S('b', 667), S('c', 666)] },
];

test('net balances sum to zero', () => {
  const b = netBalances(expenses);
  assert.deepEqual(b, { a: 1333, b: -167, c: -1166 });
  assert.equal(Object.values(b).reduce((x, y) => x + y, 0), 0);
});

test('settlements move balances', () => {
  const b = netBalances(expenses, [{ fromId: 'c', toId: 'a', amount: 1166 }]);
  assert.deepEqual(b, { a: 167, b: -167, c: 0 });
});

test('simplify settles everyone exactly with ≤ n-1 transfers', () => {
  const bal = { a: 5000, b: -2000, c: -2000, d: -1000, e: 0 };
  const ts = simplifyDebts(bal);
  assert.ok(ts.length <= 4);
  assert.ok(Object.values(apply(bal, ts)).every((v) => v === 0));
  assert.deepEqual(simplifyDebts(bal), ts); // deterministic
});

test('simplify collapses a chain A->B->C into A->C', () => {
  const ts = simplifyDebts({ a: -100, b: 0, c: 100 });
  assert.deepEqual(ts, [{ from: 'a', to: 'c', amount: 100 }]);
});

test('fuzz: random groups always settle to zero, no lost cents', () => {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let n = 0; n < 200; n++) {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const bal: Record<string, number> = {};
    let total = 0;
    ids.slice(0, -1).forEach((id) => { const v = Math.floor(rnd() * 20001) - 10000; bal[id] = v; total += v; });
    bal.f = -total;
    const ts = simplifyDebts(bal);
    assert.ok(ts.every((t) => t.amount > 0 && Number.isInteger(t.amount)));
    assert.ok(Object.values(apply(bal, ts)).every((v) => v === 0));
  }
});

test('pairwise debts agree with net balances', () => {
  const ts = pairwiseDebts(expenses);
  const zero = Object.fromEntries(Object.keys(netBalances(expenses)).map((k) => [k, 0]));
  const fromPairs = apply(zero, ts.map((t) => ({ from: t.to, to: t.from, amount: t.amount })));
  assert.deepEqual(fromPairs, netBalances(expenses));
});

test('pairwise debts match net balances for multi-payer expenses (rounding across the expense)', () => {
  const cases = [
    { payers: [S('A', 1), S('B', 1)], splits: [S('C', 1), S('D', 1)] },
    { payers: [S('A', 100), S('B', 900)], splits: [S('A', 334), S('B', 333), S('C', 333)] },
  ];
  for (let t = 1000; t <= 1100; t++) for (let a = 1; a < t; a += 37) {
    const q = Math.floor(t / 4), r = t % 4;
    cases.push({ payers: [S('A', a), S('B', t - a)], splits: ['A', 'B', 'C', 'D'].map((u, i) => S(u, q + (i < r ? 1 : 0))) });
  }
  for (const e of cases) {
    const net = netBalances([e]);
    assert.deepEqual(Object.values(apply(net, pairwiseDebts([e]))).filter((v) => v !== 0), [], JSON.stringify(e));
  }
});
