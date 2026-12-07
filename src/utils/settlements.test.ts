/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRespond, initialStatus, isConfirmed, pushStatus, respond, statusOf } from './settlements.ts';
import type { Settlement } from '../types/index.ts';

const s = (patch: Partial<Settlement> = {}): Settlement =>
  ({ id: 's', groupId: null, fromId: 'debtor', toId: 'creditor', amount: 500, currency: 'NPR', method: 'Cash', date: '', ...patch });

test('legacy settlements without status count as confirmed', () => {
  assert.equal(statusOf(s()), 'confirmed');
  assert.equal(isConfirmed(s({ status: 'pending' })), false);
  assert.equal(isConfirmed(s({ status: 'rejected' })), false);
});

test('initial status: debtor and third parties report pending, recipient or guest-recipient confirm', () => {
  assert.equal(initialStatus('debtor', 'creditor', false), 'pending');
  assert.equal(initialStatus('third', 'creditor', false), 'pending');
  assert.equal(initialStatus('creditor', 'creditor', false), 'confirmed');
  assert.equal(initialStatus('debtor', 'guest', true), 'confirmed');
});

test('only the recipient can confirm or reject, only while pending', () => {
  const p = s({ status: 'pending' });
  assert.equal(canRespond('debtor', p), false);
  assert.equal(canRespond('someone', p), false);
  assert.throws(() => respond(p, 'debtor', true, 't'));
  const ok = respond(p, 'creditor', true, 't1');
  assert.equal(ok.status, 'confirmed');
  assert.equal(ok.confirmedAt, 't1');
  assert.throws(() => respond(ok, 'creditor', false, 't2'), /pending/);
  const no = respond(p, 'creditor', false, 't3');
  assert.deepEqual([no.status, no.rejectedAt, no.confirmedAt], ['rejected', 't3', undefined]);
  assert.equal(p.status, 'pending'); // input untouched
});

test('push status: a legacy queued payment is derived like a new one, never assumed confirmed', () => {
  assert.equal(pushStatus(s(), 'debtor', false), 'pending');
  assert.equal(pushStatus(s(), 'creditor', false), 'confirmed');
  assert.equal(pushStatus(s(), 'debtor', true), 'confirmed');
  assert.equal(pushStatus(s({ status: 'rejected' }), 'debtor', false), 'rejected');
});
