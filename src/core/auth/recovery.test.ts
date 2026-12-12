/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecoveryUrl, parseSignInUrl } from './recovery.ts';

test('implicit-flow recovery link (fragment)', () => {
  assert.deepEqual(parseRecoveryUrl('splitease://reset-password#access_token=eyJhbGciOi.abc.def&expires_in=3600&refresh_token=r3fr3shT0k&token_type=bearer&type=recovery'),
    { kind: 'tokens', accessToken: 'eyJhbGciOi.abc.def', refreshToken: 'r3fr3shT0k' });
});

test('PKCE code (query), with or without a fragment', () => {
  assert.deepEqual(parseRecoveryUrl('https://app.example/reset-password?code=abcdef123456'), { kind: 'code', code: 'abcdef123456' });
  assert.deepEqual(parseRecoveryUrl('https://app.example/reset-password?code=abcdef123456#x=1'), { kind: 'code', code: 'abcdef123456' });
});

test('errors and junk', () => {
  assert.deepEqual(parseRecoveryUrl('splitease://reset-password#error=access_denied&error_description=Email+link+is+invalid+or+has+expired'),
    { kind: 'error', message: 'Email link is invalid or has expired' });
  assert.equal(parseRecoveryUrl('splitease://reset-password')?.kind, undefined);
  assert.equal(parseRecoveryUrl(null), null);
  // tokens for a non-recovery link (e.g. a sign-up confirmation) are not used to change a password
  assert.equal(parseRecoveryUrl('x://r#access_token=aaaaaaaaaa&refresh_token=bbbbbbbbbb&type=signup')?.kind, 'error');
  assert.equal(parseRecoveryUrl('x://r#access_token=<script>alert(1)</script>&refresh_token=bbbbbbbbbb&type=recovery')?.kind, 'error');
  assert.equal(parseRecoveryUrl('x://r?code=a"b')?.kind, 'error');
});

test('Google sign-in return link: tokens without a recovery type', () => {
  assert.deepEqual(parseSignInUrl('splitease://auth-callback#access_token=eyJhbGciOi.abc.def&expires_in=3600&provider_token=ya29x&refresh_token=r3fr3shT0k&token_type=bearer'),
    { kind: 'tokens', accessToken: 'eyJhbGciOi.abc.def', refreshToken: 'r3fr3shT0k' });
  assert.deepEqual(parseSignInUrl('https://app.example/auth-callback#error=access_denied&error_description=User+cancelled'), { kind: 'error', message: 'User cancelled' });
  assert.equal(parseSignInUrl('x://c#access_token=<b>&refresh_token=bbbbbbbbbb')?.kind, 'error');
  assert.equal(parseSignInUrl('https://app.example/auth-callback'), null);
});
