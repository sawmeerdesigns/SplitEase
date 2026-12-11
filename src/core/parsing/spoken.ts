/**
 * Turns a speech transcript (or casual typing) into text the expense parser already understands:
 * spoken numbers -> digits ("paanch saya" -> 500, "two point five thousand" -> 2500), romanised Nepali
 * phrases -> English ("maile tire" -> "I paid", "Ram ra Sita sanga" -> "with Ram and Sita"), filler words
 * dropped, and names heard slightly wrong snapped to a known friend's first name ("pria" -> "Priya").
 * Pure and offline. Typed text with digits and capitalised names passes through unchanged.
 */

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
// Nepali 1-10 count only in front of a scale word ("dui hajar"): alone, "tin", "char" or "das" are just words.
const NE_UNITS: Record<string, number> = {
  ek: 1, dui: 2, tin: 3, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, pach: 5, chha: 6, cha: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10, dus: 10,
};
const SCALES: Record<string, number> = {
  hundred: 100, saya: 100, sau: 100,
  thousand: 1e3, hajar: 1e3, hazar: 1e3, hajaar: 1e3, hazaar: 1e3, k: 1e3,
  lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7,
};

const PHRASES: [RegExp, string][] = [
  // fillers (said, never meant)
  [/\b(?:um+|uh+|uhm+|erm+|hmm+|you know|i mean|basically|actually|like)\b[\s,]*/gi, ''],
  [/\b(?:hai|ni|ko)\b/gi, ''],
  [/^\s*(?:ok(?:ay)?|so|well)\b[\s,]*(?:so\b[\s,]*)?/i, ''],
  // "half half", "fifty fifty", "aadha aadha", "barabar": an equal split
  [/\b(?:half[\s-]+(?:and[\s-]+)?half|fifty[\s-]+fifty|50[\s-]+50|aa?dha[\s-]+aa?dha|bara+bar)\b/gi, ' split equally '],
  // currency words
  [/\b(?:rupiya|rupaiya|rupaiyan|rupaye|rupya|rupay|rupees?)\b/gi, 'rupees'],
  // payer: "maile (momo) tire" = I paid, "Samyak le tiryo" = Samyak paid
  [/\bmaile\b(.*?)\b(?:tire|tiren|tireko|tiryo|tirdiye|tirdiyen|pay gare|pay garen|paid)\b/gi, 'I paid$1'],
  // Nepali verbs only: "Le Bistro ... Ram paid" must stay as typed
  [/(\p{L}+)\s+le\b([^,.]*?)\b(?:tire|tiryo|tireko|tirdiyo|tiris|pay garyo|pay gare)\b/giu, '$1 paid$2'],
  [/\bmaile\b/gi, 'I'],
  [/\b(?:hami|hamile)\b/gi, 'we'],
  [/\bmalai\b/gi, 'me'],
  [/\bsabai\b/gi, 'everyone'],
  [/\bra\b/gi, 'and'],
];

/** Levenshtein distance, capped: returns max+1 as soon as the words are clearly further apart. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...cur) > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Speech engines spell names as heard. A word that isn't a known first name but is one edit (two for
 * words of 6+ letters) from exactly one of them becomes that name. Ambiguous ones are left alone, and the
 * assistant then asks. ponytail: plain edit distance, no phonetics; add a sound-alike key if real
 * transcripts miss names like "samir"/"sameer" (2 edits at 5 letters, so not matched).
 */
function snapNames(text: string, known: string[], skip: Set<string>): string {
  const firsts = [...new Set(known.map((n) => n.trim().split(/\s+/)[0]).filter((n) => n.length >= 3))];
  if (!firsts.length) return text;
  const lowerSet = new Set(firsts.map((n) => n.toLowerCase()));
  // Only lowercase words (as speech engines write them) in a name position: after with/between/by/and/a comma,
  // or right before "paid". "the site", "dine out" and a typed new name like "Sitara" are left alone.
  const snap = (w: string) => {
    const l = w.toLowerCase();
    if (l.length < 4 || lowerSet.has(l) || skip.has(l)) return w;
    const max = l.length >= 6 ? 2 : 1;
    let best: string[] = [];
    let bestD = max + 1;
    for (const f of firsts) {
      if (f[0].toLowerCase() !== l[0]) continue; // speech rarely gets the first sound wrong; this keeps "bita" from becoming "Sita"
      const d = editDistance(l, f.toLowerCase(), max);
      if (d < bestD) { bestD = d; best = [f]; } else if (d === bestD && d <= max) best.push(f);
    }
    return bestD <= max && best.length === 1 ? best[0] : w;
  };
  return text
    .replace(/(\b(?:with|between|by|and|for me and)\s+|,\s*)(\p{Ll}[\p{L}\p{M}]*)/gu, (_, pre: string, w: string) => pre + snap(w))
    .replace(/(?<![\p{L}\p{M}])(\p{Ll}[\p{L}\p{M}]*)(?=\s+paid\b)/gu, (w) => snap(w));
}

type Kind = 'unit' | 'tens' | 'scale' | 'point' | 'digit' | 'and';
const strip = (w: string | undefined) => (w ?? '').replace(/[.,!?;:]+$/, '');
function classify(w: string, next: string): { kind: Kind; v: number } | null {
  const l = w.toLowerCase();
  const n = next.toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(l)) return { kind: 'digit', v: +l };
  if (l in UNITS) return { kind: 'unit', v: UNITS[l] };
  if (l in TENS) return { kind: 'tens', v: TENS[l] };
  if (l in SCALES) return { kind: 'scale', v: SCALES[l] };
  if (l === 'point') return { kind: 'point', v: 0 };
  if (l === 'and') return { kind: 'and', v: 0 };
  // "a hundred", "ek hajar", "dui saya" count only with a scale right after them
  if ((l === 'a' || l === 'an') && /^(hundred|thousand|lakh|lac)s?$/.test(n)) return { kind: 'unit', v: 1 };
  if (l in NE_UNITS && n in SCALES && n !== 'k') return { kind: 'unit', v: NE_UNITS[l] };
  return null;
}

/** Reads one spoken number starting at words[i]; null when there's nothing worth rewriting there. */
function readNumber(words: string[], i: number): { text: string; next: number } | null {
  let total = 0, cur = 0, dec: string | null = null, last: Kind | 'start' = 'start', n = 0, wordy = false, punct = '';
  let j = i;
  for (; j < words.length; j++) {
    const w = strip(words[j]);
    const tok = classify(w, strip(words[j + 1]));
    if (!tok) break;
    const ahead = classify(strip(words[j + 1]), strip(words[j + 2]));
    const { kind, v } = tok;
    if (kind === 'digit') {
      if (last === 'start') cur = v;
      else if (last === 'scale' && v < 100) cur += v; // "1 thousand 50"
      else break;
    } else if (kind === 'unit') {
      if (dec !== null) { if (v > 9) break; dec += v; }
      else if (last === 'unit' || last === 'digit' || (last === 'tens' && v >= 10)) break;
      else cur += v;
    } else if (kind === 'tens') {
      if (dec !== null || last === 'unit' || last === 'tens' || last === 'digit') break;
      cur += v;
    } else if (kind === 'point') {
      if (dec !== null || last === 'start' || last === 'scale' || ahead?.kind !== 'unit' || ahead.v > 9) break;
      dec = '';
    } else if (kind === 'and') {
      // "two hundred and fifty", never "Ram and two friends"
      if (last !== 'scale' || !ahead || (ahead.kind !== 'unit' && ahead.kind !== 'tens')) break;
    } else {
      if (last === 'start' && w.toLowerCase() === 'k') break;
      const base = (cur + (dec ? +`0.${dec}` : 0)) || 1;
      dec = null;
      if (v === 100) cur = base * 100;
      else { total += base * v; cur = 0; }
    }
    if (kind !== 'digit') wordy = true;
    if (kind !== 'and') last = kind;
    n++;
    punct = words[j].slice(w.length);
    if (punct) { j++; break; } // "five hundred, with Ram": punctuation ends the number
  }
  if (!n || !wordy) return null; // plain digits are left to the parser
  // a lone "two" (two slices, two friends, one week ago) stays a word: the parser reads those as counts
  if (n === 1 && (UNITS[strip(words[i]).toLowerCase()] ?? 99) <= 12) return null;
  const value = Math.round((total + cur + (dec ? +`0.${dec}` : 0)) * 100) / 100;
  return { text: String(value) + punct, next: j };
}

/** "one thousand two hundred fifty" -> "1250", "fifteen hundred" -> "1500", "sixty forty" -> "60 40", "dui hajar" -> "2000". */
export function spokenNumbersToDigits(text: string): string {
  // Typed text with a currency-marked amount keeps its number words ("Rs 600 for twenty coffees").
  if (/(?:\b(?:rs|npr|inr|usd|rupees?)\.?|[₹$])\s*\d|\d\s*(?:rs|npr|rupees?)\b/i.test(text)) return text;
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length;) {
    // A capitalised number word before another capitalised word is a name or title ("Fifty Shades")
    if (/^\p{Lu}/u.test(words[i]) && /^\p{Lu}/u.test(words[i + 1] ?? '') && !readNumber(words, i + 1)) { out.push(words[i++]); continue; }
    const r = readNumber(words, i);
    if (r) { out.push(r.text); i = r.next; } else out.push(words[i++]);
  }
  return out.join(' ');
}

/** Everything above, in order. `knownNames` are friends' names (any case); `skip` holds words that are never names. */
export function normalizeSpoken(input: string, knownNames: string[] = [], skip: Set<string> = new Set()): string {
  let t = String(input ?? '');
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  // "Ram and Sita sanga" (after ra -> and): Nepali puts "with" after the names
  const item = String.raw`(?<!\p{L})(?!(?:paid|i|we|me|with|and)\b)\p{L}+`;
  t = t.replace(new RegExp(String.raw`((?:${item}(?:\s*,\s*|\s+and\s+))*${item})\s+(?:sanga|sangai|sang)\b`, 'giu'), 'with $1');
  t = spokenNumbersToDigits(t);
  t = snapNames(t, knownNames, skip);
  return t.replace(/\s+([.,!?])/g, '$1').replace(/\s+/g, ' ').trim();
}
