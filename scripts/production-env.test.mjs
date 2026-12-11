import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { productionEnvProblems } from './production-env.mjs';

const KEY = 'sb_publishable_abc123';
const ok = (url, key = KEY) => productionEnvProblems({ EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key });

test('accepts a hosted https project', () => {
  assert.deepEqual(ok('https://abcdefghijk.supabase.co'), []);
});

test('refuses missing, non-https and local/private backends', () => {
  for (const url of [undefined, '', 'not a url', 'http://abcdefghijk.supabase.co', 'http://127.0.0.1:54421', 'https://127.0.0.1:54421',
    'https://localhost', 'https://192.168.1.20:54421', 'https://10.0.2.2:54421', 'https://172.20.0.1', 'https://[::1]:54421', 'https://mac.local']) {
    assert.ok(ok(url).length > 0, `should refuse ${url}`);
  }
  assert.deepEqual(ok('https://172.32.0.1'), []); // public, outside 172.16/12
});

test('refuses a missing or secret key, and never echoes it', () => {
  assert.equal(ok('https://x.supabase.co', '').length, 1);
  const secret = 'sb_secret_DO_NOT_SHIP';
  const problems = ok('https://x.supabase.co', secret);
  assert.equal(problems.length, 1);
  assert.ok(!problems.join().includes(secret));
  const serviceJwt = `e30.${Buffer.from('{"role":"service_role"}').toString('base64url')}.sig`;
  assert.equal(ok('https://x.supabase.co', serviceJwt).length, 1);
  const anonJwt = `e30.${Buffer.from('{"role":"anon"}').toString('base64url')}.sig`;
  assert.deepEqual(ok('https://x.supabase.co', anonJwt), []);
});
