/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editDistance, normalizeSpoken, spokenNumbersToDigits } from './spoken.ts';

test('spoken English numbers become digits', () => {
  const cases: [string, string][] = [
    ['five hundred', '500'],
    ['one thousand two hundred fifty', '1250'],
    ['two hundred and fifty rupees', '250 rupees'],
    ['fifteen hundred', '1500'],
    ['two point five thousand', '2500'],
    ['two point five k', '2500'],
    ['one point five', '1.5'],
    ['twenty five', '25'],
    ['two lakh fifty thousand', '250000'],
    ['a hundred bucks', '100 bucks'],
    ['split sixty forty', 'split 60 40'],
    ['5 hundred', '500'],
    ['momo five hundred, with Ram', 'momo 500, with Ram'],
  ];
  for (const [said, want] of cases) assert.equal(spokenNumbersToDigits(said), want, said);
});

test('Nepali scale words, digits 1-10 only in front of a scale', () => {
  assert.equal(spokenNumbersToDigits('paanch saya'), '500');
  assert.equal(spokenNumbersToDigits('dui hajar'), '2000');
  assert.equal(spokenNumbersToDigits('ek hajar paanch saya'), '1500');
  assert.equal(spokenNumbersToDigits('das hajar'), '10000');
  assert.equal(spokenNumbersToDigits('tin lakh'), '300000');
  assert.equal(spokenNumbersToDigits('tin friends'), 'tin friends'); // alone it's just a word
});

test('counts and plain words are left alone for the parser', () => {
  for (const t of ['I had two slices', 'Ram and two friends', 'one week ago', 'Rs 1,200 and Rs 300', '2026-11-01', 'a coffee', 'and point']) {
    assert.equal(spokenNumbersToDigits(t), t, t);
  }
});

test('fillers, currency words and Nepali phrases', () => {
  assert.equal(normalizeSpoken('um so like we had momo uh five hundred'), 'we had momo 500');
  assert.equal(normalizeSpoken('okay so taxi three hundred'), 'taxi 300');
  assert.equal(normalizeSpoken('momo hai paanch saya rupiya'), 'momo 500 rupees');
  assert.equal(normalizeSpoken('maile tire paanch saya'), 'I paid 500');
  assert.equal(normalizeSpoken('maile momo ko tireko'), 'I paid momo');
  assert.equal(normalizeSpoken('Samyak le tiryo dui hajar'), 'Samyak paid 2000');
  assert.equal(normalizeSpoken('khaja Ram ra Sita sanga'), 'khaja with Ram and Sita');
  assert.equal(normalizeSpoken('maile tire, Ram ra Sita sanga'), 'I paid, with Ram and Sita');
  assert.equal(normalizeSpoken('dal bhat half half'), 'dal bhat split equally');
  assert.equal(normalizeSpoken('fifty fifty with Ram'), 'split equally with Ram');
});

test('misheard names snap to one known friend, never to an ambiguous or distant one', () => {
  const known = ['Samyak Shrestha', 'Priya Gurung', 'Ram', 'Sita Karki', 'Sitaram'];
  assert.equal(normalizeSpoken('dinner with pria and samyuk', known), 'dinner with Priya and Samyak');
  assert.equal(normalizeSpoken('dinner with priya', known), 'dinner with priya'); // already right: untouched
  assert.equal(normalizeSpoken('lunch with zed', known), 'lunch with zed');
  assert.equal(normalizeSpoken('rita paid', known), 'rita paid'); // first sound differs
  assert.equal(normalizeSpoken('lunch with pria', known, new Set(['pria'])), 'lunch with pria'); // a word that's never a name
  // "situ" is one edit from Sita only (Sitaram is far): snaps
  assert.equal(normalizeSpoken('with situ', known), 'with Sita');
  // two friends equally close: left for the user to pick
  assert.equal(normalizeSpoken('with rama', ['Ramu', 'Rami']), 'with rama');
});

test('editDistance', () => {
  assert.equal(editDistance('pria', 'priya'), 1);
  assert.equal(editDistance('samyuk', 'samyak'), 1);
  assert.equal(editDistance('kitten', 'sitting', 5), 3);
  assert.equal(editDistance('abc', 'abcdef'), 3); // capped at max + 1
});
