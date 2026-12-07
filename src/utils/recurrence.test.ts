/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorDayOf, nextOccurrence } from './recurrence.ts';

process.env.TZ = 'America/New_York'; // DST starts 2026-03-08: local-time maths would shift the UTC hour (and the occurrence id)

test('occurrences are time-zone independent and clamp short months', () => {
  assert.equal(nextOccurrence('2026-02-15T20:00:00.000Z', 'monthly', 15), '2026-03-15T20:00:00.000Z');
  assert.equal(nextOccurrence('2026-03-05T20:00:00.000Z', 'weekly', 5), '2026-03-12T20:00:00.000Z');
  const jan31 = '2026-01-31T20:00:00.000Z';
  const feb = nextOccurrence(jan31, 'monthly', anchorDayOf(jan31));
  assert.equal(feb, '2026-02-28T20:00:00.000Z');
  assert.equal(nextOccurrence(feb, 'monthly', 31), '2026-03-31T20:00:00.000Z');
});
