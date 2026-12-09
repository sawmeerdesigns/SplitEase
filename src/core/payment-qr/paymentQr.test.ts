/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseImageDataUri, paymentQrView } from './paymentQr.ts';
import type { PaymentProfile, Settlement, User } from '../types/index.ts';

const deepFreeze = <T,>(o: T): T => {
  Object.values(o as object).forEach((v) => v && typeof v === 'object' && deepFreeze(v));
  return Object.freeze(o);
};
const users: User[] = [
  { id: 'me', name: 'Aarav', email: 'me@x', color: '' },
  { id: 'p', name: 'Priya Gurung', email: 'p@x', color: '' },
  { id: 'r', name: 'Rohan', email: 'r@x', color: '' },
  { id: 'g', name: 'Hari', email: '', color: '', guest: { createdBy: 'me', note: '' } },
];
const profiles: PaymentProfile[] = [
  { userId: 'p', providerName: 'eSewa', accountDisplayName: 'Priya G', qrUri: 'storage:p/qr.jpg' },
  { userId: 'r', providerName: 'Khalti', accountDisplayName: 'Rohan M', qrUri: null },
];

test('QR view: ready, not uploaded, guest', () => {
  const v = paymentQrView(profiles, users, 'p');
  assert.equal(v.kind, 'qr');
  assert.equal(v.kind === 'qr' && v.fileName, 'splitease-payment-qr-priya-gurung.jpg');
  const none = paymentQrView(profiles, users, 'r');
  assert.ok(none.kind === 'none');
  assert.match(none.message, /Rohan hasn't uploaded a payment QR\. Their Khalti account: Rohan M/);
  const guest = paymentQrView(profiles, users, 'g');
  assert.ok(guest.kind === 'none');
  assert.match(guest.message, /Guests don't have a SplitEase account/);
  assert.match(paymentQrView([], users, 'unknown').title, /No payment QR/);
});

test('viewing / saving / sharing a QR never changes settlement state', () => {
  const settlements: Settlement[] = [
    { id: 's1', groupId: null, fromId: 'me', toId: 'p', amount: 500, currency: 'NPR', method: 'Digital Wallet', date: '2026-01-01', status: 'pending' },
    { id: 's2', groupId: null, fromId: 'r', toId: 'me', amount: 700, currency: 'NPR', method: 'Cash', date: '2026-01-02', status: 'confirmed' },
  ];
  const state = deepFreeze({ users, profiles, settlements });
  const before = JSON.stringify(state);
  // Frozen input: any write would throw in strict-mode ESM.
  for (const id of ['p', 'r', 'g', 'me']) paymentQrView(state.profiles, state.users, id);
  assert.equal(JSON.stringify(state), before);
  // The save/share service only gets a uri + file name: it has no way to reach the store or settlements.
  const service = fs.readFileSync(new URL('../../infrastructure/share-image/index.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(service, /from '(?:@\/|(?:\.\.\/)+)store['/]|useStore|settlement/i); // relative or '@/' store imports
  assert.match(service, /export async function saveQrToDevice\(uri: string, fileName: string\)/);
  assert.match(service, /export async function shareQr\(uri: string, fileName: string\)/);
});

test('data URI parsing accepts only base64 images', () => {
  assert.deepEqual(parseImageDataUri('data:image/png;base64,iVBORw0KGgo='), { mime: 'image/png', base64: 'iVBORw0KGgo=' });
  assert.equal(parseImageDataUri('data:text/html;base64,PGgxPg=='), null);
  assert.equal(parseImageDataUri('data:image/png;base64,<script>'), null);
  assert.equal(parseImageDataUri('file:///x.jpg'), null);
});
