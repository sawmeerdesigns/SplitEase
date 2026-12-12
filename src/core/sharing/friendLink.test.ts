/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendLink, parseFriendLink } from './friendLink.ts';

test('a friend link round-trips its email, including + and spaces trimmed', () => {
  assert.equal(parseFriendLink(friendLink(' a.b+c@mail.com ')), 'a.b+c@mail.com');
});

test('a bare email is accepted; other codes are not', () => {
  assert.equal(parseFriendLink('sita@example.com'), 'sita@example.com');
  assert.equal(parseFriendLink('000201010211...esewa'), null);
  assert.equal(parseFriendLink('https://evil.example/?email=x@y.com'), null);
  assert.equal(parseFriendLink('fracx://friend/new?email=%E0%A4'), null);
});

test('friend QR codes made before the rename (splitease://) still work', () => {
  assert.equal(parseFriendLink('splitease://friend/new?email=sita%40example.com'), 'sita@example.com');
  assert.ok(friendLink('sita@example.com').startsWith('fracx://'));
});
