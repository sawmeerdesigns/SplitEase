import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordProblem } from './password.ts';

test('passwords must match the Supabase rule', () => {
  assert.equal(passwordProblem('Kathmandu#2026'), null);
  assert.equal(passwordProblem('password1'), 'Add an uppercase letter and a symbol such as ! @ # ?');
  assert.equal(passwordProblem('Ab1!'), 'Use at least 8 characters');
  assert.equal(passwordProblem('abc'), 'Use at least 8 characters, with an uppercase letter, a number and a symbol such as ! @ # ?');
  assert.equal(passwordProblem('ABCDEFG1 '), 'Add a lowercase letter and a symbol such as ! @ # ?'); // a space isn't one of Supabase's symbols
});
