/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNameMatches, labelFor, soundKey, suggestPeople } from './people.ts';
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

test('sound keys: spellings a speech engine mixes up for South Asian names', () => {
  for (const [a, b] of [['Bashistha', 'Vasista'], ['Basishta', 'Bashistha'], ['Samyak', 'Samyek'], ['Sameer', 'Samir'], ['Dhiraj', 'Diraj'], ['Aakash', 'Akash'], ['Wishal', 'Vishal']] as const) {
    const ka = soundKey(a), kb = soundKey(b);
    assert.ok(ka === kb || Math.abs(ka.length - kb.length) <= 1, `${a}/${b}: ${ka} vs ${kb}`);
  }
});

test('suggestPeople: closest-sounding people first, nobody for unrelated words', () => {
  const u = (id: string, name: string) => ({ id, name, email: '', color: '' });
  const people = [u('1', 'Vasistha Adhikari'), u('2', 'Samyak Shrestha'), u('3', 'Sita Rai'), u('4', 'Priya Gurung'), u('5', 'Bikash Thapa')];
  const ids = (heard: string) => suggestPeople(people, heard).map((p) => p.id);
  assert.equal(ids('bashistha')[0], '1');
  assert.equal(ids('basista')[0], '1');
  assert.equal(ids('samyek')[0], '2');
  assert.equal(ids('sam yak')[0], '2');
  assert.equal(ids('samya')[0], '2');
  assert.equal(ids('bikas')[0], '5');
  assert.equal(ids('preya')[0], '4');
  assert.deepEqual(ids('television'), []);
  assert.deepEqual(ids('x'), []);
});
