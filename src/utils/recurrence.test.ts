/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorDayOf, nextOccurrence, occurrenceOf } from './recurrence.ts';
import type { Expense } from '../types/index.ts';

process.env.TZ = 'America/New_York'; // DST starts 2026-03-08: local-time maths would shift the UTC hour (and the occurrence id)

test('occurrences are time-zone independent and clamp short months', () => {
  assert.equal(nextOccurrence('2026-02-15T20:00:00.000Z', 'monthly', 15), '2026-03-15T20:00:00.000Z');
  assert.equal(nextOccurrence('2026-03-05T20:00:00.000Z', 'weekly', 5), '2026-03-12T20:00:00.000Z');
  const jan31 = '2026-01-31T20:00:00.000Z';
  const feb = nextOccurrence(jan31, 'monthly', anchorDayOf(jan31));
  assert.equal(feb, '2026-02-28T20:00:00.000Z');
  assert.equal(nextOccurrence(feb, 'monthly', 31), '2026-03-31T20:00:00.000Z');
});

test('a recurred items expense gets new, deterministic item ids', () => {
  const item = (id: string) => ({ id, name: 'Rent', quantity: 1, price: 100, assignees: [{ userId: 'a', weight: 1 }] });
  const e = { id: '11111111-1111-4111-8111-111111111111', recurring: 'monthly', date: '2026-01-01T12:00:00.000Z', comments: [],
    itemSplit: { items: [item('22222222-2222-4222-8222-222222222222')], tax: 0, serviceCharge: 0, discount: 0, allocation: 'proportional', manualExtras: [] } } as unknown as Expense;
  const a = occurrenceOf(e, '2026-02-01T12:00:00.000Z');
  const b = occurrenceOf(e, '2026-03-01T12:00:00.000Z');
  const ids = [e.itemSplit!.items[0].id, a.itemSplit!.items[0].id, b.itemSplit!.items[0].id];
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.every((x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)));
  assert.equal(occurrenceOf(e, '2026-02-01T12:00:00.000Z').itemSplit!.items[0].id, ids[1]); // same on every device
  assert.equal(a.recurring, 'none');
});
