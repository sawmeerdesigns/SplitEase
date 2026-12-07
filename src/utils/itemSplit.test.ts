/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateItemSplit, editorToItemSplit, itemParticipants, itemSplitToEditor, parseQty } from './itemSplit.ts';
import type { BillItem, ItemSplit } from '../types/index.ts';
import type { ItemEditorState } from './itemSplit.ts';

const item = (name: string, price: number, who: (string | [string, number])[], quantity = 1): BillItem => ({
  id: name, name, price, quantity, assignees: who.map((w) => (typeof w === 'string' ? { userId: w, weight: 1 } : { userId: w[0], weight: w[1] })),
});
const bill = (items: BillItem[], extra: Partial<ItemSplit> = {}): ItemSplit => ({ items, tax: 0, serviceCharge: 0, discount: 0, allocation: 'proportional', manualExtras: [], ...extra });
const amounts = (r: { splits: { userId: string; amount: number }[] }) => Object.fromEntries(r.splits.map((s) => [s.userId, s.amount]));
const sum = (r: { splits: { amount: number }[] }) => r.splits.reduce((a, s) => a + s.amount, 0);

test('single-owner items', () => {
  const r = calculateItemSplit(1500, bill([item('Momo', 1000, ['a']), item('Coke', 500, ['b'])]));
  assert.equal(r.error, null);
  assert.deepEqual(amounts(r), { a: 1000, b: 500 });
});

test('shared item split equally, remainder deterministic', () => {
  const r = calculateItemSplit(1000, bill([item('Pizza', 1000, ['a', 'b', 'c'])]));
  assert.deepEqual(amounts(r), { a: 334, b: 333, c: 333 });
  assert.equal(sum(r), 1000);
});

test('custom portions: 2 slices vs 3 vs 1', () => {
  const r = calculateItemSplit(250000, bill([item('Pizza', 250000, [['me', 2], ['rahul', 3], ['sita', 1]])]));
  assert.deepEqual(amounts(r), { me: 83333, rahul: 125000, sita: 41667 });
  assert.equal(sum(r), 250000);
});

test('tax + service + discount allocated proportionally and sum exactly', () => {
  // items 1000 (a) + 500 (b) + 300 shared; 13% VAT 234, 10% service 180, discount 100
  const s = bill([item('Thali', 1000, ['a']), item('Lassi', 500, ['b']), item('Fries', 300, ['a', 'b'])], { tax: 234, serviceCharge: 180, discount: 100 });
  const r = calculateItemSplit(1800 + 234 + 180 - 100, s);
  assert.equal(r.error, null);
  assert.equal(sum(r), 2114);
  const a = r.breakdown.find((p) => p.userId === 'a')!, b = r.breakdown.find((p) => p.userId === 'b')!;
  assert.equal(a.items, 1150);
  assert.equal(b.items, 650);
  assert.equal(a.tax + b.tax, 234);
  assert.equal(a.service + b.service, 180);
  assert.equal(a.discount + b.discount, 100);
  assert.ok(a.tax > b.tax);
});

test('rounding remainders never lose a cent (fuzz)', () => {
  for (let seed = 1; seed < 300; seed++) {
    const p = [seed * 7 % 997 + 1, seed * 13 % 499, seed * 31 % 311 + 1];
    const s = bill([item('x', p[0], ['a', 'b', 'c']), item('y', p[1], [['a', 2], ['c', 1]]), item('z', p[2], ['b'])], { tax: seed % 97, serviceCharge: seed % 53, discount: seed % 29 });
    const total = p[0] + p[1] + p[2] + s.tax + s.serviceCharge - s.discount;
    const r = calculateItemSplit(total, s);
    assert.equal(r.error, null, `seed ${seed}`);
    assert.equal(sum(r), total, `seed ${seed}`);
    assert.deepEqual(calculateItemSplit(total, s), r); // deterministic
  }
});

test('invalid totals and inputs are errors, not silent fixes', () => {
  const s = bill([item('A', 1000, ['a'])], { tax: 130 });
  const r = calculateItemSplit(1200, s);
  assert.match(r.error!, /add up/);
  assert.equal(r.computedTotal, 1130);
  assert.match(calculateItemSplit(1000, bill([item('A', 1000, [])])).error!, /assign/);
  assert.match(calculateItemSplit(0, bill([])).error!, /at least one item/);
  assert.match(calculateItemSplit(1000, bill([item('A', 10.5, ['a'])])).error!, /price/);
  assert.match(calculateItemSplit(1000, bill([item('A', 1000, [['a', 1.5]])])).error!, /whole/);
  assert.match(calculateItemSplit(1000, bill([item('A', 1000, ['a'], 0)])).error!, /quantity/);
  assert.match(calculateItemSplit(1000, bill([item('A', 1000, ['a', 'a'])])).error!, /twice/);
  assert.match(calculateItemSplit(-100, bill([item('A', 100, ['a'])], { discount: 200 })).error!, /discount/);
  assert.match(calculateItemSplit(1000, bill([item('A', 1000, ['a'])], { tax: -5 })).error!, /0 or more/);
});

test('manual extras must add up and go to item holders', () => {
  const items = [item('A', 1000, ['a']), item('B', 1000, ['b'])];
  const ok = calculateItemSplit(2200, bill(items, { tax: 300, discount: 100, allocation: 'manual', manualExtras: [{ userId: 'a', amount: 200 }, { userId: 'b', amount: 0 }] }));
  assert.equal(ok.error, null);
  assert.deepEqual(amounts(ok), { a: 1200, b: 1000 });
  assert.match(calculateItemSplit(2200, bill(items, { tax: 300, discount: 100, allocation: 'manual', manualExtras: [{ userId: 'a', amount: 100 }] })).error!, /add up/);
  assert.match(calculateItemSplit(2200, bill(items, { tax: 200, allocation: 'manual', manualExtras: [{ userId: 'z', amount: 200 }] })).error!, /had an item/);
});

test('zero-price item without assignee is allowed; participants list', () => {
  const s = bill([item('Free water', 0, []), item('Tea', 200, ['a', 'b'])]);
  assert.equal(calculateItemSplit(200, s).error, null);
  assert.deepEqual(itemParticipants(s), ['a', 'b']);
});

test('editor text state round-trips and parses money without floats', () => {
  const st: ItemEditorState = {
    merchant: ' Bhojan ', allocation: 'proportional', manualText: {},
    rows: [{ id: 'r1', name: ' Momo ', qtyText: '2', priceText: '500.50', weights: { a: 1, b: 2, c: 0 } }, { id: 'r2', name: 'Tea', qtyText: 'x', priceText: '1,200', weights: {} }],
    taxText: '65.07', serviceText: '', discountText: '-10',
  };
  const s = editorToItemSplit(st);
  assert.deepEqual(s.items[0], { id: 'r1', name: 'Momo', quantity: 2, price: 50050, assignees: [{ userId: 'a', weight: 1 }, { userId: 'b', weight: 2 }] });
  assert.equal(s.items[1].quantity, 0); // invalid -> the calculator reports it
  assert.equal(s.items[1].price, 120000);
  assert.deepEqual([s.tax, s.serviceCharge, s.discount, s.merchant], [6507, 0, 1000, 'Bhojan']);
  assert.deepEqual(editorToItemSplit(itemSplitToEditor(s)), s);
  // after a scope change, people no longer in the group/friend list lose their (now invisible) assignments
  assert.deepEqual(editorToItemSplit(st, ['b']).items[0].assignees, [{ userId: 'b', weight: 2 }]);
  assert.equal(parseQty('1.5'), 1.5);
  assert.equal(parseQty('-1'), 0);
});
