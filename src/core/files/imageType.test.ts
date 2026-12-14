import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageType } from './imageType.ts';

const bytes = (...parts: (number[] | string)[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));

test('images are told apart by their first bytes, not their name', () => {
  assert.equal(imageType(bytes([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(imageType(bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(imageType(bytes('RIFF', [1, 2, 3, 4], 'WEBP')), 'image/webp');
  assert.equal(imageType(bytes([0, 0, 0, 24], 'ftyp', 'heic')), 'image/heic');
});

test('anything else is refused', () => {
  assert.equal(imageType(bytes('<html><scr')), null);
  assert.equal(imageType(bytes('%PDF-1.7')), null);
  assert.equal(imageType(bytes([0, 0, 0, 24], 'ftyp', 'mp42')), null); // a video in the same box format
  assert.equal(imageType(new Uint8Array()), null);
});
