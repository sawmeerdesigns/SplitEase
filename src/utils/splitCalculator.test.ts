/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, calculateSplit, convertAmount, payersRemaining, strangers } from './splitCalculator.ts';
import type { SplitInput } from '../types/index.ts';

const inp = (vals: number[], included = vals.map(() => true)): SplitInput[] =>
  vals.map((value, i) => ({ userId: `u${i}`, value, included: included[i] }));
const amounts = (r: { splits: { amount: number }[] }) => r.splits.map((s) => s.amount);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

test('allocate never loses a cent and is deterministic', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(200, [1, 1, 1]), [67, 67, 66]);
  assert.deepEqual(allocate(1, [1, 1, 1]), [1, 0, 0]);
  assert.deepEqual(allocate(0, [1, 2]), [0, 0]);
  for (let t = 0; t < 500; t += 7) assert.equal(sum(allocate(t, [3, 5, 7, 11])), t);
  assert.throws(() => allocate(1.5, [1]));
});

test('equal: only included people, remainder goes first', () => {
  const r = calculateSplit(1000, 'equal', inp([0, 0, 0, 0], [true, true, true, false]));
  assert.deepEqual(amounts(r), [334, 333, 333]);
  assert.equal(r.error, null);
  assert.match(calculateSplit(1000, 'equal', inp([0], [false])).error!, /at least one/);
});

test('exact: must equal total, reports remaining', () => {
  assert.equal(calculateSplit(2000, 'exact', inp([1500, 500])).error, null);
  const r = calculateSplit(2000, 'exact', inp([1500, 400]));
  assert.equal(r.remaining, 100);
  assert.ok(r.error);
  assert.equal(calculateSplit(2000, 'exact', inp([1500, 600])).remaining, -100);
});

test('percent: must total 100, rounding exact to the cent', () => {
  const r = calculateSplit(1000, 'percent', inp([33.33, 33.33, 33.34]));
  assert.equal(r.error, null);
  assert.equal(sum(amounts(r)), 1000);
  assert.deepEqual(amounts(r), [333, 333, 334]);
  assert.equal(calculateSplit(1000, 'percent', inp([33.333, 33.333, 33.334])).error, null); // 3 decimals summing to 100
  const bad = calculateSplit(1000, 'percent', inp([50, 30]));
  assert.equal(bad.remaining, 20);
  assert.ok(bad.error);
});

test('shares: integer weights', () => {
  assert.deepEqual(amounts(calculateSplit(900, 'shares', inp([2, 1]))), [600, 300]);
  assert.deepEqual(amounts(calculateSplit(1000, 'shares', inp([1, 1, 1]))), [334, 333, 333]);
  assert.ok(calculateSplit(1000, 'shares', inp([1.5, 1])).error);
  assert.ok(calculateSplit(1000, 'shares', inp([0, 0])).error);
});

test('adjust: equal base plus offsets', () => {
  // 2000 total, A had +350 extra drinks: base 1650 split 3 ways = 550 each
  const r = calculateSplit(2000, 'adjust', inp([350, 0, 0]));
  assert.deepEqual(amounts(r), [900, 550, 550]);
  assert.equal(sum(amounts(r)), 2000);
  assert.ok(calculateSplit(100, 'adjust', inp([200, 0])).error);
  assert.ok(calculateSplit(100, 'adjust', inp([-200, 0])).error); // negative share
});

test('payers and currency conversion', () => {
  assert.equal(payersRemaining(2000, [{ userId: 'a', amount: 1500 }, { userId: 'b', amount: 500 }]), 0);
  assert.equal(payersRemaining(2000, [{ userId: 'a', amount: 1500 }]), 500);
  assert.equal(convertAmount(1000, 133.5), 133500); // $10 -> Rs 1335
  assert.equal(convertAmount(333, 1.005), 335);
});

test('strangers: payer/split users outside the scope are caught (F4)', () => {
  const people = ['me', 'bikash', 'sita'];
  assert.deepEqual(strangers(people, [{ userId: 'rohan', amount: 900 }], [{ userId: 'me', amount: 900 }]), ['rohan']);
  assert.deepEqual(strangers(people, [{ userId: 'me', amount: 900 }], [{ userId: 'sita', amount: 900 }]), []);
});

test('allocate stays exact past 2^53 (identity weights come back unchanged)', () => {
  assert.deepEqual(allocate(224205466, [139683205, 84522261]), [139683205, 84522261]);
  assert.deepEqual(allocate(1e13, [1e13 - 1, 1]), [1e13 - 1, 1]);
});
