import type { Category, Currency } from '../types/index.ts';
import { CATEGORIES, detectCategory } from '../categories/categories.ts';
import { parseMoney } from '../money/currency.ts';
import { normalizeSpoken } from './spoken.ts';

/**
 * Deterministic natural-language expense parser (the assistant's default engine: free, offline, no key).
 * "We ordered pizza for Rs. 2,500. I had two slices, Rahul had three, and Sita had one." ->
 * { title: 'Pizza', amount: 250000, currency: 'NPR', splitMethod: 'shares', shares: me 2, Rahul 3, Sita 1, … }
 * Output is a suggestion: names are resolved and every amount is recomputed by the split calculator.
 */
export const ME = 'me'; // stands for the person typing, wherever a name can appear

export type MissingField = 'amount' | 'payer' | 'participants' | 'names' | 'shares' | 'group' | 'currency';
export interface ParsedExpense {
  title: string;
  amount: number | null; // minor units
  currency: Currency | null;
  category: Category;
  date: string; // YYYY-MM-DD
  /** ME, a name as typed, or null when the text doesn't say who paid */
  payer: string | null;
  /** names as typed (never ME) */
  participants: string[];
  includesMe: boolean;
  /** "me and two friends": people mentioned without a name */
  unnamedCount: number;
  splitMethod: 'equal' | 'shares' | 'exact';
  /** shares: portions; exact: minor units. name is ME or a typed name. */
  shares: { name: string; value: number }[];
  /** "the roommates", "in Pokhara Trip" */
  groupHint: string | null;
  missing: { field: MissingField; message: string }[];
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, half: 0, both: 2, couple: 2,
};
const numberOf = (w: string): number | null => (/^\d{1,3}$/.test(w) ? +w : NUMBER_WORDS[w.toLowerCase()] ?? null);

const STOP = new Set(`i we me my us our you your he she they them it its the a an and or but with for of at in on to from by
yesterday today tonight tomorrow last this that next ago day days week morning evening night afternoon
split splitting equally evenly between among amongst each everyone everybody all total bill was is were be been came comes come
rs npr inr usd eur gbp rupees rupee dollars dollar euros euro pounds pound paid pay pays bought buy ordered order had have has ate eat took
got get spent spend covered cover treated treat owes owe share shares worth cost costs also just only then so and plus extra
slices slice pieces piece plates plate cups cup glasses glass bottles bottle rounds round items item portion portions
friends friend people persons others guys colleagues roommates flatmates housemates team family group gang
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december
not except without myself hi hey please add new expense amount note half both couple lakh lakhs lac lacs crore crores cr
him her his hers who whom what which okay ok yes no so well like um uh hmm already owed equal equals percent bucks cash card esewa khalti fonepay
hundred thousand hajar saya flat k`.split(/\s+/));
const CATEGORY_WORDS = new Set(Object.keys(CATEGORIES).concat(
  'lunch dinner breakfast brunch cafe coffee restaurant pizza momo momos drinks beer snack snacks food tea bar grocery groceries supermarket vegetables milk taxi uber pathao indrive fuel petrol bus parking cab flight hotel trip ticket tickets rent wifi internet electricity water gas movie netflix concert party shopping clothes gift medicine doctor gym'.split(' '),
  'chowmein chaumin khaja chiya thakali dal daal bhat bhaat khana sekuwa samosa chatpate'.split(' '),
));
const GROUP_WORDS = ['roommates', 'flatmates', 'housemates', 'teammates', 'team', 'colleagues', 'family', 'gang', 'group', 'everyone', 'everybody', 'flat'];

const CUR = String.raw`(?:rs\.?|npr|inr|₹|\$|usd|€|eur|£|gbp)`;
const NUM = String.raw`\d[\d,]*(?:\.\d{1,2})?`;
const CUR_WORD = String.raw`(?:rupees?|rs\.?|npr|inr|dollars?|usd|bucks|euros?|eur|pounds?|gbp)`;
const MULT = String.raw`(k|lakhs?|lacs?|crores?|cr)`; // 2k, 2 lakh (1,00,000), 1 crore (1,00,00,000)
const AMOUNT_RE = new RegExp(String.raw`(${CUR})\s*(${NUM})\s*${MULT}?\b|(${NUM})\s*${MULT}?\s*(${CUR_WORD})(?![a-z])`, 'gi');

function currencyOf(tag: string, fallback: Currency): Currency {
  const t = tag.toLowerCase().replace('.', '');
  if (t === '₹' || t === 'inr') return 'INR';
  if (t === 'npr') return 'NPR';
  if (t === 'rs' || t.startsWith('rupee')) return fallback === 'INR' ? 'INR' : 'NPR';
  if (t === 'bucks') return fallback; // slang for the local money: "500 bucks" in Kathmandu is rupees
  if (t === '$' || t === 'usd' || t.startsWith('dollar')) return 'USD';
  if (t === '€' || t === 'eur' || t.startsWith('euro')) return 'EUR';
  return 'GBP';
}
const toMinor = (num: string, mult: string | undefined) => {
  const m = (mult ?? '').toLowerCase();
  const v = parseMoney(num) * (m === 'k' ? 1e3 : m.startsWith('la') ? 1e5 : m.startsWith('cr') ? 1e7 : 1);
  return v > 1e13 ? 0 : v; // same cap as parseMoney, after the multiplier
};

const MONTH_RE = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const BARE_RE = new RegExp(String.raw`(?<![\d.,-])(${NUM})\s*${MULT}?(?![\d%a-z-])(?!\s*(?:%|percent|people|persons|friends?|guys|others|of us|slices?|pieces?|plates?|cups?|glasses|bottles?|rounds?|items?|portions?|days?|weeks?|months?|years?|hours?|minutes?|am|pm|st|nd|rd|th|${MONTH_RE})\b)`, 'gi');
const BARE_BEFORE = new RegExp(String.raw`(?:\b(?:${MONTH_RE})[a-z]*|\b(?:had|ate|took|got|drank|ordered|have|has|on|at|room|flat|table|no\.?|number|floor|block|ward|house|apt|gate|bus|seat))\s*$`, 'i');

interface Amount { value: number; currency: Currency | null; index: number; end: number }
function findAmounts(text: string, fallback: Currency): Amount[] {
  const out: Amount[] = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const value = m[2] ? toMinor(m[2], m[3]) : toMinor(m[4], m[5]);
    if (value > 0) out.push({ value, currency: currencyOf(m[1] ?? m[6], fallback), index: m.index!, end: m.index! + m[0].length });
  }
  if (!out.length) {
    // bare number after a money verb: "paid 800 for coffee", "total was 1200"
    const m = text.match(new RegExp(String.raw`\b(?:paid|pay|spent|cost|costs|total(?: bill)?(?: was| is| of)?|bill(?: was| is| of)?|came to|for)\s+(${NUM})\s*${MULT}?\b(?!\s*(?:${Object.keys(NUMBER_WORDS).join('|')}|people|friends|slices?|pieces?|of us|days?))`, 'i'));
    if (m) {
      const value = toMinor(m[1], m[2]);
      if (value > 0) out.push({ value, currency: null, index: m.index!, end: m.index! + m[0].length });
    }
  }
  if (!out.length) {
    // spoken: "momo 500 with Ram" has no currency and no money verb. Any number that isn't a count, a date or a percentage.
    for (const m of text.matchAll(BARE_RE)) {
      if (BARE_BEFORE.test(text.slice(Math.max(0, m.index! - 12), m.index))) continue;
      const value = toMinor(m[1], m[2]);
      if (value > 0) out.push({ value, currency: null, index: m.index!, end: m.index! + m[0].length });
    }
  }
  return out;
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** 2026-02-31 parses (as 3 March) but isn't a real day: it must survive the round trip. */
const isRealDay = (ymd: string) => { const d = new Date(`${ymd}T12:00:00`); return !isNaN(d.getTime()) && localDay(d) === ymd; };
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseRelativeDate(text: string, now: Date): string {
  const t = text.toLowerCase();
  const shift = (days: number) => { const d = new Date(now); d.setDate(d.getDate() - days); return localDay(d); };
  if (/\bday before yesterday\b/.test(t)) return shift(2);
  if (/\byesterday\b|\blast night\b/.test(t)) return shift(1);
  let m = t.match(/\b(\d{1,2}|a|one|two|three|four|five|six|seven)\s+days?\s+ago\b/);
  if (m) return shift(numberOf(m[1]) ?? 0);
  if (/\b(a|one|last)\s+week\s+ago\b|\blast week\b/.test(t)) return shift(7);
  m = t.match(/\b(last|on|this past)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    const back = (now.getDay() - WEEKDAYS.indexOf(m[2]) + 7) % 7;
    return shift(back === 0 && m[1] !== 'on' ? 7 : back);
  }
  m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m && isRealDay(m[0])) return m[0];
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/) ?? t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (m) {
    const [day, mon] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
    const d = new Date(now.getFullYear(), MONTHS.indexOf(mon), day, 12);
    if (d.getMonth() === MONTHS.indexOf(mon)) {
      if (d > now) d.setFullYear(d.getFullYear() - 1); // "5 Dec" said in January means last December
      return localDay(d);
    }
  }
  return localDay(now);
}

const LIST_OPENERS = new Set(['with', 'between', 'among', 'amongst', 'by', 'owe']);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LIST_KEEPERS = new Set(['and', 'me', 'i', 'myself', 'us']);

/**
 * Name-like words: capitalised and not an everyday word, or a known person's first name typed in any case.
 * Speech often comes lowercase, so an unknown lowercase word also counts where only a person can stand:
 * in a list after "with / between / by / for me and" ("with samyak and priya"), or right before "paid".
 */
function findNames(text: string, known: Set<string>): { name: string; index: number }[] {
  const out: { name: string; index: number }[] = [];
  const re = /\p{L}[\p{L}\p{M}'’-]*/gu; // José, Zoë, not just ASCII
  let cur: { name: string; index: number; end: number } | null = null;
  let list = false;
  let prevEnd = 0;
  for (const m of text.matchAll(re)) {
    const word = m[0].replace(/['’]s$/i, '');
    const lower = word.toLowerCase();
    const end = m.index! + m[0].length;
    if (!/^[\s,&]*$/.test(text.slice(prevEnd, m.index))) list = false; // a full stop or a number ends the list
    prevEnd = end;
    const ordinary = STOP.has(lower) || CATEGORY_WORDS.has(lower) || lower in NUMBER_WORDS;
    const spokenName = !ordinary && (list || /^\s+paid\b/i.test(text.slice(end)));
    const isName = !ordinary && (/^\p{Lu}\p{Ll}/u.test(word) || known.has(lower) || spokenName);
    if (LIST_OPENERS.has(lower) || (lower === 'for' && /^\s+(?:me|us)\b/i.test(text.slice(end)))) list = true;
    else if (!isName && !LIST_KEEPERS.has(lower)) list = false;
    if (!isName) { cur = null; continue; }
    // "Sita Karki": consecutive capitalised words separated by one space are one name
    if (cur && text.slice(cur.end, m.index) === ' ' && /^\p{Lu}/u.test(word)) {
      cur.name += ' ' + word;
      cur.end = m.index! + m[0].length;
      out[out.length - 1].name = cur.name;
      continue;
    }
    cur = { name: word, index: m.index!, end: m.index! + m[0].length };
    out.push({ name: word, index: m.index! });
  }
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * `knownNames`: friends' names, so lowercase or misheard names in speech are still found.
 * `knownGroups`: group names, so "momo in pokhara trip" points at the Pokhara Trip group.
 */
export function parseExpenseText(input: string, opts: { now?: Date; defaultCurrency?: Currency; knownNames?: string[]; knownGroups?: string[] } = {}): ParsedExpense {
  const notNames = new Set([...STOP, ...CATEGORY_WORDS, ...Object.keys(NUMBER_WORDS), ...(opts.knownGroups ?? []).flatMap((g) => g.toLowerCase().split(/\s+/))]);
  const text = normalizeSpoken(String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000), opts.knownNames, notNames);
  const lower = text.toLowerCase();
  const now = opts.now ?? new Date();
  const fallback = opts.defaultCurrency ?? 'NPR';
  const known = new Set((opts.knownNames ?? []).map((n) => n.trim().split(' ')[0].toLowerCase()).filter((n) => n && !STOP.has(n)));
  const missing: ParsedExpense['missing'] = [];

  // "split 60 40", "split it 70/30": two percentages, read before amounts so they aren't taken for the bill
  const pctM = text.match(/\bsplit(?: it)?(?: in| as)? (\d{1,2})\s*%?\s*(?:\/|-|by|to|and|,|:)?\s*(\d{1,2})\s*%?(?!\d)/i);
  const pct = pctM && +pctM[1] + +pctM[2] === 100 ? [+pctM[1], +pctM[2]] : null;

  // ----- amount: the one next to "total/bill/came to", else the largest mentioned -----
  const amounts = findAmounts(pctM && pct ? text.replace(pctM[0], ' '.repeat(pctM[0].length)) : text, fallback);
  const totalIdx = lower.search(/\b(total|bill|came to|altogether|in all|overall)\b/);
  const chosen = (totalIdx >= 0 ? amounts.find((a) => a.index >= totalIdx) : undefined) ?? [...amounts].sort((a, b) => b.value - a.value)[0];
  let amount = chosen?.value ?? null;
  const currency = chosen?.currency ?? null;

  // ----- people -----
  const names = findNames(text, known);
  const NAME_ALT = names.length ? names.map((n) => esc(n.name)).join('|') : '(?!)';
  const SUBJ = String.raw`\b(I|${NAME_ALT})(?:['’]s)?`;

  let payer: string | null = null;
  const payM = text.match(new RegExp(String.raw`${SUBJ}\s+(?:paid|bought|covered|treated|picked up|got the bill|footed|spent|settled)\b`, 'i'))
    ?? text.match(new RegExp(String.raw`\bpaid (?:for )?by (me|${NAME_ALT})(?![\p{L}\p{M}])`, 'iu'));
  if (payM) payer = /^(i|me)$/i.test(payM[1]) ? ME : names.find((n) => n.name.toLowerCase() === payM[1].toLowerCase())?.name ?? payM[1];
  else if (/\bmy treat\b|\bon me\b/i.test(text)) payer = ME;

  // consumption: "I had two slices, Rahul had three" / exact: "Rahul owes Rs 300", "Sita's share is 400"
  const shares: ParsedExpense['shares'] = [];
  let splitMethod: ParsedExpense['splitMethod'] = 'equal';
  const who = (w: string) => (/^(i|me)$/i.test(w) ? ME : names.find((n) => n.name.toLowerCase() === w.toLowerCase())?.name ?? w);
  const exactRe = new RegExp(String.raw`${SUBJ}\s+(owes?|had|ate|spent|share (?:is|was)|part (?:is|was)|portion (?:is|was)|should pay|pays?)\s+(?:${CUR}\s*)?(${NUM})\s*${MULT}?(?:\s*${CUR_WORD})?`, 'gi');
  for (const m of text.matchAll(exactRe)) {
    // money, not a count: a currency, or a verb that only takes money ("Sita owes 300", not "Sita had 3" or "I spent 1200" = payer)
    if (!(/^(?!had|ate|spent)/i.test(m[2]) || new RegExp(CUR + '|' + CUR_WORD, 'i').test(m[0]))) continue;
    const v = toMinor(m[3], m[4]);
    // "I spent Rs 1200 on dinner with Sita": the payer spending the whole bill is the total, not their share
    if (/^spent$/i.test(m[2]) && who(m[1]) === payer && v === amount) continue;
    if (v > 0 && !shares.some((s) => s.name === who(m[1]))) shares.push({ name: who(m[1]), value: v });
  }
  if (shares.length >= 1) splitMethod = 'exact';
  else {
    const countWords = Object.keys(NUMBER_WORDS).join('|');
    const shareRe = new RegExp(String.raw`${SUBJ}\s+(?:had|ate|took|got|drank|ordered|used|have|has)\s+(\d{1,3}|${countWords})\b(?!\s*(?:${CUR_WORD}|%))`, 'gi');
    for (const m of text.matchAll(shareRe)) {
      const n = numberOf(m[2]);
      if (n !== null && n > 0 && !shares.some((s) => s.name === who(m[1]))) shares.push({ name: who(m[1]), value: n });
    }
    if (shares.length >= 2) splitMethod = 'shares';
    else shares.length = 0;
  }

  // group hints: "between the roommates", "in Pokhara Trip"
  let groupHint: string | null = null;
  const gw = lower.match(new RegExp(String.raw`\b(?:the|my|our|all|with|between|among|amongst)\s+(?:the\s+|my\s+|our\s+)?(${GROUP_WORDS.join('|')})\b`));
  if (gw) groupHint = gw[1];
  // a group the user has, named anywhere ("momo in pokhara trip"); the longest name wins
  const knownGroup = (opts.knownGroups ?? []).map((g) => g.trim()).filter(Boolean).sort((a, b) => b.length - a.length)
    .find((g) => new RegExp(String.raw`(?<![\p{L}\d])${esc(g)}(?![\p{L}\d])`, 'iu').test(text));
  if (knownGroup) groupHint = knownGroup;
  // "in Pokhara Trip group", also lowercase from speech: up to four words between "in/for/to" and "group"
  const inGroup = text.match(/\b(?:in|for|to|into) (?:the |our |my )?((?:(?!(?:in|for|to|the|with|and) )[\p{L}\d'’-]+ ){0,3}[\p{L}\d'’-]+) group\b/iu)
    ?? text.match(/\bgroup ((?:[A-Z0-9][\w'’-]*)(?: [A-Z0-9][\w'’-]*)*)/);
  if (inGroup) groupHint = inGroup[1];
  const groupNameWords = new Set((groupHint ?? '').toLowerCase().split(' '));

  const participants = [...new Set(names.map((n) => n.name).filter((n) => !groupNameWords.has(n.toLowerCase().split(' ')[0])))];
  shares.forEach((s) => { if (s.name !== ME && !participants.includes(s.name)) participants.push(s.name); });

  // "I owe Samyak 300" / "I owe him 300": they paid and my part is 300. "He owes me 300": I paid, theirs is 300.
  // A pronoun means the one person named; with nobody or several named, it's left for the user to fill in.
  const other = participants.length === 1 ? participants[0] : null;
  const iOwe = text.match(new RegExp(String.raw`\bI\s+owe\s+(him|her|them|${NAME_ALT})\s+(?:${CUR}\s*)?(${NUM})\s*${MULT}?`, 'iu'));
  const owesMe = text.match(new RegExp(String.raw`\b(he|she|they|${NAME_ALT})\s+owes?\s+me\s+(?:${CUR}\s*)?(${NUM})\s*${MULT}?`, 'iu'));
  const owe = iOwe ?? owesMe;
  if (!shares.length && owe) {
    const named = /^(him|her|them|he|she|they)$/i.test(owe[1]) ? other : who(owe[1]);
    const v = toMinor(owe[2], owe[3]);
    if (named && v > 0) {
      if (amount === null || amount < v) amount = v;
      const [debtor, creditor] = iOwe ? [ME, named] : [named, ME];
      payer = creditor;
      shares.push({ name: debtor, value: v }, { name: creditor, value: amount - v });
      splitMethod = 'exact';
      if (!participants.includes(named)) participants.push(named);
    }
  } else if (!payer) {
    // "taxi 300, I owe Samyak": no amount for my part, but Samyak paid
    const owed = text.match(new RegExp(String.raw`\bI\s+owe\s+(${NAME_ALT})(?![\p{L}\p{M}])`, 'iu'));
    if (owed) payer = who(owed[1]);
  }

  const unnamedM = lower.match(new RegExp(String.raw`\b(\d{1,2}|${Object.keys(NUMBER_WORDS).filter((w) => NUMBER_WORDS[w] > 1).join('|')})\s+(?:other\s+)?(friends?|colleagues|others|guys|people|persons|roommates|flatmates|coworkers|cousins)\b`));
  let unnamedCount = 0;
  if (unnamedM) {
    const n = numberOf(unnamedM[1]) ?? 0;
    // "four people" is a head count that may include me and the named people; "two friends" are extra people
    unnamedCount = /people|persons/.test(unnamedM[2]) ? Math.max(0, n - 1 - participants.length) : Math.max(0, n - participants.length);
  }

  const excludesMe = /\b(not me|except me|without me|excluding me|i didn['’]?t (have|eat|join|drink))\b/i.test(text);
  const mentionsMe = /\b(we|us|me|myself|our|ours|i had|i ate|i got|i took|i drank|i also|i joined|with)\b/i.test(text) || shares.some((s) => s.name === ME);
  const includesMe = !excludesMe && (mentionsMe || !!groupHint || participants.length === 0 || payer !== ME);
  // "Rs 300 each": a per-person amount, the bill is that times the head count
  const perHead = chosen && /^\s*(?:each|per (?:person|head)|apiece|a head)\b/i.test(text.slice(chosen.end));
  if (perHead && amount !== null) {
    const total = amount * (participants.length + unnamedCount + (includesMe ? 1 : 0));
    amount = total > 1e13 ? amount : total;
  }
  // "split 60 40" between me and one other person: the first number is mine. Portions 60:40 are the same split.
  if (pct && !shares.length && includesMe && other && participants.length === 1) {
    shares.push({ name: ME, value: pct[0] }, { name: other, value: pct[1] });
    splitMethod = 'shares';
  }

  // ----- title / category / date -----
  const noBill = lower.replace(/\bbill\b/g, ' ');
  const category = detectCategory(noBill) ?? detectCategory(lower) ?? 'general';
  const keyword = lower.split(/[^a-z]+/).find((w) => CATEGORY_WORDS.has(w) && !['bill', 'general', 'food', 'travel'].includes(w));
  const forM = text.match(/\bfor (?:the |a |an |some )?([a-z][a-z ]{2,30}?)(?= for\b| with\b| at\b| and\b|[.,!?]|$)/i);
  const forWhat = forM && !/^(me|us|everyone|all|rs|npr|inr|\d)/i.test(forM[1]) && !names.some((n) => forM[1].includes(n.name)) ? forM[1] : null;
  let title = keyword ? cap(keyword) : forWhat ? cap(forWhat.trim()) : CATEGORIES[category].label;
  if (category === 'general' && !keyword && !forWhat) title = 'Expense';
  if (/\bdaa?l[ -]?bhaa?t\b/.test(lower)) title = 'Dal bhat';
  title = title.slice(0, 60);
  const date = parseRelativeDate(text, now);

  // ----- what we still need to ask -----
  if (amount === null) missing.push({ field: 'amount', message: 'How much was it in total?' });
  else if (!currency) missing.push({ field: 'currency', message: `No currency given; using ${fallback}` });
  if (!payer) missing.push({ field: 'payer', message: 'Who paid? (assumed you)' });
  if (unnamedCount > 0) missing.push({ field: 'names', message: `Who ${unnamedCount === 1 ? 'is the other person' : `are the ${unnamedCount} other people`}? Pick or name them.` });
  if (!participants.length && !groupHint && !unnamedCount) missing.push({ field: 'participants', message: 'Who was this split with?' });
  if (groupHint && !participants.length) missing.push({ field: 'group', message: `Which group is “${groupHint}”?` });
  if (splitMethod !== 'equal') {
    const everyone = [...(includesMe ? [ME] : []), ...participants];
    const without = everyone.filter((p) => !shares.some((s) => s.name === p));
    if (without.length) missing.push({ field: 'shares', message: `No ${splitMethod === 'exact' ? 'amount' : 'portion'} given for ${without.map((p) => (p === ME ? 'you' : p)).join(', ')}` });
  }
  return { title, amount, currency, category, date, payer, participants, includesMe, unnamedCount, splitMethod, shares, groupHint, missing };
}

// ---------- validation of untrusted structured output (the optional LLM) ----------

const CURRENCIES_OK: Currency[] = ['NPR', 'INR', 'USD', 'EUR', 'GBP'];
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : null);

/**
 * Accepts any value (e.g. JSON from an LLM) and returns a ParsedExpense only if every field has the
 * right shape and range; otherwise null, and the caller keeps the local parser's result.
 */
export function validateParsedExpense(v: unknown): ParsedExpense | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const title = str(o.title, 60);
  if (!title) return null;
  const amount = o.amount === null ? null : Number.isSafeInteger(o.amount) && (o.amount as number) > 0 && (o.amount as number) <= 1e13 ? (o.amount as number) : undefined;
  if (amount === undefined) return null;
  const currency = o.currency === null ? null : CURRENCIES_OK.includes(o.currency as Currency) ? (o.currency as Currency) : undefined;
  if (currency === undefined) return null;
  const category = (Object.keys(CATEGORIES) as Category[]).includes(o.category as Category) ? (o.category as Category) : 'general';
  const date = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) && isRealDay(o.date) ? o.date : null;
  if (!date) return null;
  const payer = o.payer === null ? null : str(o.payer, 60);
  if (o.payer !== null && !payer) return null;
  if (!Array.isArray(o.participants) || o.participants.length > 30 || !o.participants.every((p) => typeof p === 'string')) return null;
  const participants = [...new Set(o.participants.map((p) => str(p, 60)).filter((p): p is string => !!p && p.toLowerCase() !== ME))];
  if (typeof o.includesMe !== 'boolean') return null;
  const unnamedCount = Number.isInteger(o.unnamedCount) && (o.unnamedCount as number) >= 0 && (o.unnamedCount as number) <= 50 ? (o.unnamedCount as number) : null;
  if (unnamedCount === null) return null;
  if (!['equal', 'shares', 'exact'].includes(o.splitMethod as string)) return null;
  const splitMethod = o.splitMethod as ParsedExpense['splitMethod'];
  if (!Array.isArray(o.shares) || o.shares.length > 30) return null;
  const shares: ParsedExpense['shares'] = [];
  for (const s of o.shares) {
    const name = str((s as { name?: unknown })?.name, 60);
    const value = (s as { value?: unknown })?.value;
    if (!name || !Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > 1e13) return null;
    shares.push({ name: name.toLowerCase() === ME ? ME : name, value: value as number });
  }
  const groupHint = o.groupHint === null || o.groupHint === undefined ? null : str(o.groupHint, 60);
  const fields: MissingField[] = ['amount', 'payer', 'participants', 'names', 'shares', 'group', 'currency'];
  const missing = Array.isArray(o.missing)
    ? o.missing.slice(0, 10).flatMap((m) => {
      const f = (m as { field?: unknown })?.field, msg = str((m as { message?: unknown })?.message, 200);
      return fields.includes(f as MissingField) && msg ? [{ field: f as MissingField, message: msg }] : [];
    })
    : [];
  return { title, amount, currency, category, date, payer: payer && payer.toLowerCase() === ME ? ME : payer, participants, includesMe: o.includesMe, unnamedCount, splitMethod, shares, groupHint, missing };
}
