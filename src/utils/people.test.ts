/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNameMatches, labelFor } from './people.ts';
import type { User } from '../types/index.ts';

const users: User[] = [
  { id: 'me', name: 'Aarav', email: 'me@x', color: '' },
  { id: 'p1', name: 'Priya Gurung', email: 'priya@x', color: '' },
  { id: 'g1', name: 'Priya', email: '', color: '', guest: { createdBy: 'me', note: 'yoga class' } },
  { id: 'g2', name: 'priya  ', email: '', color: '', guest: { createdBy: 'p1', note: '' } },
  { id: 'r', name: 'Rohan', email: 'rohan@x', color: '' },
];

test('name matches: exact (case/space-insensitive) and first-name, never fuzzy', () => {
  assert.deepEqual(findNameMatches(users, ' PRIYA ').map((u) => u.id), ['p1', 'g1', 'g2']);
  assert.deepEqual(findNameMatches(users, 'priya gurung').map((u) => u.id), ['p1']);
  assert.deepEqual(findNameMatches(users, 'Pri'), []);
  assert.deepEqual(findNameMatches(users, ''), []);
});

test('labels disambiguate only when names clash', () => {
  assert.equal(labelFor(users[4], users, 'me'), 'Rohan');
  assert.equal(labelFor(users[1], users, 'me'), 'Priya Gurung');
  assert.equal(labelFor(users[2], users, 'me'), 'Priya (Guest · yoga class · added by you)');
  assert.equal(labelFor(users[3], users, 'me'), 'priya (Guest)');
});
