/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ME, parseExpenseText, parseRelativeDate, validateParsedExpense } from './expenseParser.ts';

const NOW = new Date(2026, 11, 7, 15, 0); // Monday 7 Dec 2026, 15:00 local
const p = (t: string, o: Parameters<typeof parseExpenseText>[1] = {}) => parseExpenseText(t, { now: NOW, ...o });
const fields = (r: ReturnType<typeof p>) => r.missing.map((m) => m.field);

test('spec 1: lunch with Rahul and Sita, total Rs. 1,200', () => {
  const r = p('I had lunch with Rahul and Sita. The total bill was Rs. 1,200.');
  assert.equal(r.title, 'Lunch');
  assert.equal(r.amount, 120000);
  assert.equal(r.currency, 'NPR');
  assert.equal(r.category, 'food');
  assert.deepEqual(r.participants, ['Rahul', 'Sita']);
  assert.equal(r.includesMe, true);
  assert.equal(r.splitMethod, 'equal');
  assert.equal(r.payer, null);
  assert.deepEqual(fields(r), ['payer']);
  assert.equal(r.date, '2026-12-07');
});

test('spec 2: pizza by slices', () => {
  const r = p('We ordered pizza for Rs. 2,500. I had two slices, Rahul had three, and Sita had one.');
  assert.equal(r.title, 'Pizza');
  assert.equal(r.amount, 250000);
  assert.equal(r.splitMethod, 'shares');
  assert.deepEqual(r.shares, [{ name: ME, value: 2 }, { name: 'Rahul', value: 3 }, { name: 'Sita', value: 1 }]);
  assert.deepEqual(r.participants, ['Rahul', 'Sita']);
  assert.equal(r.includesMe, true);
});

test('spec 3: coffee for me and two unnamed friends -> ask for names', () => {
  const r = p('I paid Rs. 800 for coffee for me and two friends.');
  assert.equal(r.title, 'Coffee');
  assert.equal(r.amount, 80000);
  assert.equal(r.payer, ME);
  assert.equal(r.includesMe, true);
  assert.equal(r.unnamedCount, 2);
  assert.deepEqual(r.participants, []);
  assert.deepEqual(fields(r), ['names']);
});

test('spec 4: yesterday groceries between the roommates', () => {
  const r = p('Yesterday, I bought groceries for Rs. 3,000. Split equally between the roommates.');
  assert.equal(r.title, 'Groceries');
  assert.equal(r.category, 'groceries');
  assert.equal(r.amount, 300000);
  assert.equal(r.payer, ME);
  assert.equal(r.date, '2026-12-06');
  assert.equal(r.groupHint, 'roommates');
  assert.equal(r.splitMethod, 'equal');
  assert.deepEqual(r.participants, []);
  assert.deepEqual(fields(r), ['group']);
});

test('variations: other payer, currencies, k suffix, rupees word', () => {
  let r = p('Rahul paid $45.50 for the taxi with me and Sita');
  assert.equal(r.payer, 'Rahul');
  assert.equal(r.amount, 4550);
  assert.equal(r.currency, 'USD');
  assert.equal(r.category, 'transport');
  assert.deepEqual(r.participants, ['Rahul', 'Sita']);
  r = p('dinner 2.5k rupees with priya, paid by priya', { knownNames: ['Priya Gurung'] });
  assert.equal(r.amount, 250000);
  assert.equal(r.payer, 'priya');
  assert.deepEqual(r.participants, ['priya']);
  assert.equal(p('Movie tickets ₹600 with Amit').currency, 'INR');
  assert.equal(p('Movie tickets Rs 600 with Amit', { defaultCurrency: 'INR' }).currency, 'INR');
  assert.equal(p('Beers €30 with Hans').currency, 'EUR');
  assert.equal(p('Fish and chips £18 with Ollie').currency, 'GBP');
  assert.equal(p('Sita Karki and I shared a cab for Rs 500').participants[0], 'Sita Karki');
});

test('bare amount without currency is kept and flagged', () => {
  const r = p('I paid 800 for momo with Bikash');
  assert.equal(r.amount, 80000);
  assert.equal(r.currency, null);
  assert.ok(fields(r).includes('currency'));
});

test('missing amount and missing people', () => {
  const r = p('coffee');
  assert.equal(r.amount, null);
  assert.deepEqual(fields(r), ['amount', 'payer', 'participants']);
});

test('exact amounts per person', () => {
  const r = p('Dinner total Rs 1,000. Rahul owes Rs 600 and I had Rs 400');
  assert.equal(r.amount, 100000);
  assert.equal(r.splitMethod, 'exact');
  assert.deepEqual(r.shares, [{ name: 'Rahul', value: 60000 }, { name: ME, value: 40000 }]);
});

test('paying for someone else does not include me', () => {
  const r = p("I paid Rs 500 for Rahul's taxi");
  assert.equal(r.payer, ME);
  assert.equal(r.includesMe, false);
  assert.deepEqual(r.participants, ['Rahul']);
  assert.equal(p('Snacks Rs 300 with Rahul, not me').includesMe, false);
});

test('head count: "for 4 people" with one named', () => {
  const r = p('Lunch Rs 2000 for 4 people with Rahul');
  assert.equal(r.unnamedCount, 2);
});

test('relative dates', () => {
  assert.equal(parseRelativeDate('day before yesterday', NOW), '2026-12-05');
  assert.equal(parseRelativeDate('3 days ago', NOW), '2026-12-04');
  assert.equal(parseRelativeDate('last friday', NOW), '2026-12-04');
  assert.equal(parseRelativeDate('last monday', NOW), '2026-11-30');
  assert.equal(parseRelativeDate('on monday', NOW), '2026-12-07');
  assert.equal(parseRelativeDate('on 2 Dec', NOW), '2026-12-02');
  assert.equal(parseRelativeDate('on 25 Dec', NOW), '2025-12-25');
  assert.equal(parseRelativeDate('last night', NOW), '2026-12-06');
  assert.equal(parseRelativeDate('2026-11-01', NOW), '2026-11-01');
});

test('garbage never throws', () => {
  for (const t of ['', '   ', 'Rs', '$$$', 'a'.repeat(5000), 'I paid Rs 99999999999999999 for x']) assert.doesNotThrow(() => p(t));
  assert.equal(p('I paid Rs 99999999999999999 for x').amount, null);
});

test('validateParsedExpense: accepts good shape, rejects bad', () => {
  const good = p('We ordered pizza for Rs. 2,500. I had two slices, Rahul had three, and Sita had one.');
  assert.deepEqual(validateParsedExpense(JSON.parse(JSON.stringify(good))), good);
  assert.equal(validateParsedExpense(null), null);
  assert.equal(validateParsedExpense('text'), null);
  assert.equal(validateParsedExpense({ ...good, amount: 12.5 }), null);
  assert.equal(validateParsedExpense({ ...good, amount: -5 }), null);
  assert.equal(validateParsedExpense({ ...good, currency: 'BTC' }), null);
  assert.equal(validateParsedExpense({ ...good, date: 'tomorrow' }), null);
  assert.equal(validateParsedExpense({ ...good, splitMethod: 'magic' }), null);
  assert.equal(validateParsedExpense({ ...good, shares: [{ name: 'x', value: 1.5 }] }), null);
  assert.equal(validateParsedExpense({ ...good, participants: [1, 2] }), null);
  assert.equal(validateParsedExpense({ ...good, category: 'crypto' })!.category, 'general');
  assert.equal(validateParsedExpense({ ...good, title: 'x'.repeat(500) })!.title.length, 60);
});

test('QA review: "paid by Meena" is Meena, not the "me" prefix', () => {
  assert.equal(p('Lunch Rs 500 paid by Meena').payer, 'Meena');
  assert.equal(p('Taxi Rs 300 paid by Megha').payer, 'Megha');
  assert.equal(p('Lunch Rs 500 paid by me').payer, ME);
});

test('QA review: "spent" without a currency is the payer, not an exact share', () => {
  for (const t of ['I spent 1200 on dinner with Sita', 'Sita spent 800 on taxi split with me']) {
    const r = p(t);
    assert.equal(r.splitMethod, 'equal', t);
    assert.deepEqual(r.shares, [], t);
  }
});

test('"I spent <total>" is the bill, not my exact share', () => {
  const p = p('I spent Rs 1200 on dinner with Sita', { knownNames: ['Sita'] });
  assert.equal(p.amount, 120000);
  assert.equal(p.payer, ME);
  assert.equal(p.splitMethod, 'equal');
  assert.deepEqual(p.shares, []);
});
