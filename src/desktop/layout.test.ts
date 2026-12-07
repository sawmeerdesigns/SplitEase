import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isWideRoute } from './layout.ts';

test('only screens with a desktop layout get the wide column', () => {
  for (const p of ['/', '/activity', '/payments', '/account', '/group/g1', '/friend/u1']) assert.ok(isWideRoute(p), p);
  for (const p of ['/group/new', '/friend/new', '/expense/add', '/expense/e1', '/settle', '/friends', '/insights', '/notifications', '/payment-qr', '/group/g1/x']) assert.ok(!isWideRoute(p), p);
});
