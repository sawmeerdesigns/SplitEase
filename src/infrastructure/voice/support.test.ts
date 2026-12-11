/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage, nativeSupport, sameLocale, webSupport, type NativeCaps } from './support.ts';

const android: NativeCaps = { os: 'android', apiLevel: 34, recognitionAvailable: true, onDeviceAvailable: true, installedLocales: ['en_US'] };
const ios: NativeCaps = { os: 'ios', apiLevel: 0, recognitionAvailable: true, onDeviceAvailable: true, installedLocales: [] };

test('sameLocale ignores case and _ vs -', () => {
  assert.ok(sameLocale('en_US', 'en-US'));
  assert.ok(sameLocale('EN-us', 'en-US'));
  assert.ok(!sameLocale('en-GB', 'en-US'));
});

test('native: on-device capable phones with the model are allowed', () => {
  assert.deepEqual(nativeSupport(android, 'en-US'), { ok: true });
  assert.deepEqual(nativeSupport(ios, 'en-US'), { ok: true }); // iOS: installedLocales is not checked (it lists every supported locale)
});

test('native: never allowed without guaranteed on-device recognition', () => {
  assert.equal(nativeSupport({ ...android, apiLevel: 32 }, 'en-US').ok, false);
  assert.equal(nativeSupport({ ...android, onDeviceAvailable: false }, 'en-US').ok, false);
  assert.equal(nativeSupport({ ...ios, onDeviceAvailable: false }, 'en-US').ok, false);
  assert.equal(nativeSupport({ ...ios, recognitionAvailable: false }, 'en-US').ok, false);
  assert.equal(nativeSupport({ ...android, os: 'windows' }, 'en-US').ok, false);
});

test('native: Android without the downloaded model says how to get it', () => {
  const r = nativeSupport({ ...android, installedLocales: ['de-DE'] }, 'en-US');
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.reason : '', /Download the English speech model/);
  assert.equal(nativeSupport(android, 'ne-NP').ok, false);
});

test('web: only on-device statuses start; others explain', () => {
  assert.deepEqual(webSupport('available', 'en-US'), { ok: true });
  assert.equal(webSupport('downloadable', 'en-US'), 'install');
  assert.equal(webSupport('downloading', 'en-US'), 'install');
  const none = webSupport('no-api', 'en-US');
  assert.match(none !== 'install' && !none.ok ? none.reason : '', /isn’t available in this browser yet/);
  assert.equal((webSupport('unavailable', 'en-US') as { ok: boolean }).ok, false);
});

test('errorMessage: quiet endings vs explained failures', () => {
  assert.equal(errorMessage('aborted'), null);
  assert.equal(errorMessage('no-speech'), null);
  assert.match(errorMessage('not-allowed', 'On-device recognition is unavailable for this locale') ?? '', /On-device recognition isn’t available/);
  assert.match(errorMessage('not-allowed', 'denied') ?? '', /Allow the microphone/);
  assert.match(errorMessage('service-not-allowed') ?? '', /On-device/);
  assert.match(errorMessage('network') ?? '', /Try again/);
});
