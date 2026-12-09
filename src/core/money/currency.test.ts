/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, fxRate, parseMoney } from './currency.ts';
import { convertAmount } from '../splitting/splitCalculator.ts';

test('fxRate keeps precision for small rates (F6)', () => {
  assert.ok(Math.abs(fxRate('NPR', 'USD') / (1 / 136.5) - 1) < 0.0001);
  assert.equal(fxRate('USD', 'USD'), 1);
  // round trip loses at most a unit, not ~0.4%
  const back = convertAmount(convertAmount(100000, fxRate('USD', 'NPR')), fxRate('NPR', 'USD'));
  assert.ok(Math.abs(back - 100000) <= 1, `round trip gave ${back}`);
});

test('parseMoney is exact and strict', () => {
  assert.equal(parseMoney('12.5'), 1250);
  assert.equal(parseMoney('0.29'), 29);
  assert.equal(parseMoney('1,234.56'), 123456);
  assert.equal(parseMoney('-3'), -300);
  assert.equal(parseMoney('1.'), 100);
  assert.equal(parseMoney('.5'), 50);
  assert.equal(parseMoney('12,50'), 1250); // comma as decimal separator
  assert.equal(parseMoney('0,99'), 99);
  assert.equal(parseMoney('1,234'), 123400); // thousands separator
  for (const bad of ['99999999999999999', '100000000001']) assert.equal(parseMoney(bad), 0, bad); // too large
  for (const bad of ['', '.', '-', '1.005', '1e3', 'abc', '1.2.3']) assert.equal(parseMoney(bad), 0, bad);
});

test('formatMoney', () => {
  assert.equal(formatMoney(240000, 'NPR'), 'Rs. 2,400');
  assert.equal(formatMoney(12345678, 'INR'), '₹1,23,456.78');
  assert.equal(formatMoney(-1050, 'USD'), '-$10.50');
});
