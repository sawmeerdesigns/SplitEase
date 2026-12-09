/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currencyOnScope, currentReceipt, isIncluded, scanScope } from './expenseForm.ts';
import { fxRate } from '../money/currency.ts';

test('editing a group expense: a member who joined later is not included unless ticked', () => {
  assert.equal(isIncluded('equal', undefined, true), false);
  assert.equal(isIncluded('equal', true, true), true);
  assert.equal(isIncluded('equal', undefined, false), true); // new expense: everyone by default
  assert.equal(isIncluded('exact', undefined, true), true);
});

test('changing group keeps a prefill currency, otherwise takes the group currency', () => {
  assert.deepEqual(currencyOnScope('USD', 'USD', 'NPR'), { currency: 'USD', rate: String(fxRate('USD', 'NPR')) });
  assert.deepEqual(currencyOnScope(undefined, 'USD', 'NPR'), { currency: 'NPR', rate: '1' });
});

test('scan keeps the friend context, or the group', () => {
  assert.deepEqual(scanScope(undefined, 'rahul'), { prefill: { groupId: null, friendIds: ['rahul'] }, params: { friendId: 'rahul' } });
  assert.deepEqual(scanScope('trip', 'rahul'), { prefill: { groupId: 'trip', friendIds: undefined }, params: { groupId: 'trip' } });
  assert.deepEqual(scanScope(undefined, undefined), { prefill: { groupId: undefined, friendIds: undefined }, params: {} });
});

test('a removed or replaced receipt is not shown on the detail page', () => {
  const signed = { uri: 'storage:a/1.jpg', url: 'https://x/1' };
  assert.equal(currentReceipt(signed, 'storage:a/1.jpg'), 'https://x/1');
  assert.equal(currentReceipt(signed, null), null);
  assert.equal(currentReceipt(signed, 'storage:a/2.jpg'), null);
  assert.equal(currentReceipt(null, 'storage:a/1.jpg'), null);
});
