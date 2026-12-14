import type { Currency } from '../types/index.ts';

/**
 * Deterministic receipt-text parser: OCR lines in, structured draft out. Pure TypeScript, no network.
 * OCR text is untrusted: everything here is a suggestion the user reviews and edits before saving.
 * All money is integer minor units.
 */
export interface ReceiptLine { name: string; quantity: number; price: number }
export interface ParsedReceipt {
  merchant: string | null;
  date: string | null; // YYYY-MM-DD (AD); null when missing or only a Bikram Sambat date was found
  currency: Currency | null;
  items: ReceiptLine[];
  subtotal: number | null;
  tax: number | null;
  serviceCharge: number | null;
  discount: number | null;
  total: number | null;
  warnings: string[];
}

const MAX_LINES = 400;
const MAX_LINE = 200;
const MAX_MINOR = 1e11; // 1 billion major units: anything bigger is OCR noise

/**
 * Fix the classic OCR swaps: O/o inside numbers -> 0, l/I/| next to digits -> 1, S inside numbers -> 5,
 * 0 between letters -> O; Devanagari digits (०-९) -> 0-9; specks after the last amount ("Rs.40.00." / "30,00 *") dropped.
 */
export function cleanOcrLine(line: string): string {
  let s = line.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[|¦]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LINE);
  for (let i = 0; i < 3; i++) {
    s = s
      .replace(/(?<=\d[.,]?)[oO]|(?<=^|[\s.,₹$€£])[oO](?=[.,]?\d)/g, '0')
      .replace(/(?<=^|[\s.,₹$€£])[lI](?=\d)/g, '1') // also right after "Rs."
      .replace(/(?<=\d)S(?=\d)|(?<=^|\s)S(?=\d+[.,]\d\d$)/g, '5') // 2S0.00, "Total S30.00"
      .replace(/(?<=[A-Za-z])0(?=[A-Za-z])/g, 'O');
  }
  return s
    .replace(/\b(rs|npr|inr)\s*[.,;:]{1,2}\s*(?=\d)/gi, '$1.') // "Rs ,80.00" / "Rs, 80.00" / "Rs,30.00" (tesseract) -> "Rs.80.00"
    .replace(/^(\d{1,2})\s*[%*]\s+(?=[a-z])/i, '$1 x ') // "1 % Black Tea": tesseract reads the x as %
    .replace(/(?<=\d)[\s'"`*º°.,~’‘“”•·]+$/, '');
}

/** "1,234.50" / "1,20,000" / "12,50" (decimal comma) -> minor units; null if not money-shaped. */
export function parseAmountToken(tok: string): number | null {
  let t = tok.trim();
  if (/^\d+,\d{2}$/.test(t)) t = t.replace(',', '.');
  if (!/^(\d{1,3}(,\d{2,3})*|\d+)(\.\d{1,2})?$/.test(t)) return null;
  const [int, dec = ''] = t.replace(/,/g, '').split('.');
  const v = Number(int) * 100 + Number(dec.padEnd(2, '0'));
  return Number.isSafeInteger(v) && v <= MAX_MINOR ? v : null;
}

interface Tok { value: number; raw: string; start: number; end: number }
// A number not glued to letters (500ml, 2.5%, 13:45 are not amounts).
const NUM = /(?<![\w,:/]|\d\.)\d[\d,]*(?:\.\d{1,2})?(?![\w%:]|\/(?!-)|\.\d)/g; // 1,250/- is the rupee suffix, 12/05 is not money
function tokens(line: string): Tok[] {
  const out: Tok[] = [];
  for (const m of line.matchAll(NUM)) {
    const v = parseAmountToken(m[0]);
    if (v !== null) out.push({ value: v, raw: m[0], start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}
/** Is the last number at the very end of the line (ignoring currency marks and a trailing minus)? */
const endsWithAmount = (line: string, t: Tok | undefined) => !!t && /^(?:\/-|[\s\-–)])*(?:[a-z]{0,3})?\s*$/i.test(line.slice(t.end)) && !/[a-z]{2,}/i.test(line.slice(t.end));

const CUR_MARK = /(?:\b(?:rs|npr|inr|usd|eur|gbp)\b\.?|रु\.?|[₹$€£])/gi;

export function detectCurrency(text: string, fallback: Currency | null = null): Currency | null {
  const t = text.toLowerCase();
  if (/₹|\binr\b|\b(c|s|i|ut)gst\b|\bgstin\b/.test(t)) return 'INR';
  if (/\bnpr\b|रु/.test(t)) return 'NPR';
  if (/€|\beur\b/.test(t)) return 'EUR';
  if (/£|\bgbp\b/.test(t)) return 'GBP';
  if (/\brs\b\.?|\brupees?\b/.test(t)) return fallback === 'INR' ? 'INR' : 'NPR';
  if (/\$|\busd\b/.test(t)) return 'USD';
  return fallback;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // 31 Feb
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

/** Finds an AD date. US receipts (USD) read 01/02 as month/day, everything else as day/month. */
export function detectDate(lines: string[], currency: Currency | null): { date: string | null; bs: boolean } {
  let bs = false;
  for (const l of lines) {
    const s = l.toLowerCase();
    let m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (m) {
      const y = +m[1];
      if (y >= 2070 && y <= 2100) { bs = true; continue; } // Bikram Sambat (e.g. 2081/08/15): not converted
      const d = iso(y, +m[2], +m[3]);
      if (d) return { date: d, bs };
    }
    m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
    if (m) {
      let [a, b] = [+m[1], +m[2]];
      const y = fullYear(+m[3]);
      if (y >= 2070 && y <= 2100) { bs = true; continue; }
      const us = currency === 'USD' ? a <= 12 || b > 12 : a <= 12 && b > 12;
      if (us) [a, b] = [b, a];
      const d = iso(y, b, a);
      if (d) return { date: d, bs };
    }
    m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?[\s-]*(\d{2,4})\b/);
    if (m) { const d = iso(fullYear(+m[3]), MONTHS.indexOf(m[2]) + 1, +m[1]); if (d) return { date: d, bs }; }
    m = s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})\b/);
    if (m) { const d = iso(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2]); if (d) return { date: d, bs }; }
  }
  return { date: null, bs };
}
const hasDate = (l: string) => detectDate([l], null).date !== null || /\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/.test(l);

type Kind = 'subtotal' | 'total' | 'tax' | 'service' | 'discount' | 'ignore' | 'header' | null;
function classify(line: string): { kind: Kind; priority: number } {
  // keywords are matched on a copy where OCR digits-in-words are letters again (T0TAL)
  const s = line.toLowerCase().replace(/0/g, 'o').replace(/1(?=[a-z])/g, 'l');
  if (/^items?\s*:?$/.test(s.trim()) || /\b(qty|quantity)\b.*\b(rate|price|amount|amt)\b|^(particulars|description|item)s?\b.*\b(amount|amt|price)\b/.test(s)) return { kind: 'header', priority: 0 };
  if (/\bincl(\.|uded|uding|usive)?\b/.test(s)) return { kind: 'ignore', priority: 0 }; // VAT already inside prices
  if (/taxable|\btax\s*invoice|(vat|pan|tax|gst)\s*(no|reg|number|#|id)\b|gstin|\bpan\b/.test(s)) return { kind: 'ignore', priority: 0 };
  if (/su[bs8]\s*-?\s*tota?l|total\s*before|gross\s*(amount|total)/.test(s)) return { kind: 'subtotal', priority: 0 };
  if (/\b(cash|change|tender(ed)?|card|visa|master\s*card|amex|upi|esewa|khalti|fonepay|paid|payment|round(ing)?\s*(off|adj)?|balance(?!\s*due)|refund|points?)\b/.test(s)) return { kind: 'ignore', priority: 0 };
  if (/grand\s*tota?l|कुल\s*जम्मा/.test(s)) return { kind: 'total', priority: 3 };
  if (/net\s*(tota?l|amount|payable)|amount\s*(due|payable)|balance\s*due|total\s*(due|payable|amount)|bill\s*amount|^payable\b/.test(s)) return { kind: 'total', priority: 2 };
  if (/\btota?l\s*(?:no\.?\s*of\s*)?(?:qty|quantity|items?|pcs|pieces|units|savings?|saved|you\s*saved)\b/.test(s)) return { kind: 'ignore', priority: 0 }; // a count or a memo, not the bill
  if (/\btota?l\s*(?:discount|disc)\b/.test(s)) return { kind: 'discount', priority: 0 };
  if (/\btota?l\b|जम्मा/.test(s)) return { kind: 'total', priority: 1 };
  if (/discount|\bdisc\b|\bless\b|coupon|promo|savings?\b|\boff\b|छुट/.test(s)) return { kind: 'discount', priority: 0 };
  if (/service|\badd(?:l|itional)?\.?\s*charges?\b|\bextra\s*charges?\b|\bsvc\b|^s\.?\s?c\.?\b|\btips?\b|gratuity|सेवा\s*शुल्क/.test(s)) return { kind: 'service', priority: 0 };
  if (/\b(vat|gst|cgst|sgst|igst|utgst|hst|pst|tax|cess)\b|भ्याट|मू\.?\s*अ\.?\s*कर/.test(s)) return { kind: 'tax', priority: 0 };
  if (/^[a-z]{2,5}-?\d{4,}$/i.test(line.trim())) return { kind: 'ignore', priority: 0 }; // an order / bill id ("ORD-10510"), not "Roll-150"
  if (/\b(tel|phone|mobile|ph|fax|invoice|bill\s*no|receipt\s*no|order\s*(no|#|id)|token|table|cashier|server|waiter|guest|pax|covers?|thank|visit|www\.|https?:|@\w|date|time|kot|counter|terminal)\b/.test(s)) return { kind: 'ignore', priority: 0 };
  if (/\b(st|street|road|rd|marg|ave|avenue|chowk|tole|nagar|floor|lane|blvd|suite)\b\.?/.test(s) && !endsWithAmount(line, tokens(line).at(-1))) return { kind: 'ignore', priority: 0 };
  return { kind: null, priority: 0 };
}

/**
 * OCR money noise on thermal receipts: "R$.200,00" / "RS,30,00" (Rs read as R$, decimal point read as a comma),
 * "HookahRs.600.00" (price glued to the name), ": Rs. 1340.00" (the value half of "TOTAL : ...").
 */
function normalizeMoney(line: string): string {
  return line
    .replace(/(?<=^|[\s:;(])R[s$5][.,]?\s*(?=\d)/gi, 'Rs. ') // R$. / RS, / Rs -> "Rs. "
    .replace(/(?<=[a-z])R[s$][.,]\s*(?=\d)/gi, ' Rs. ') // glued: "HookahRs.600.00"
    .replace(/(?<=\d),(\d{2})(?![\d.,])/g, '.$1'); // "30,00" -> "30.00" (Indian "1,20,000" keeps its 3-digit groups)
}

const BOILERPLATE = /tax\s*invoice|invoice|receipt|estimate|bill\b|welcome|abbreviated|original|copy|customer|duplicate/i;
const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length; // any script: Devanagari item names count

function parseItem(line: string): ReceiptLine | null {
  let l = line.replace(/^\s*\d{1,2}[.)]\s+/, ''); // "1. Momo" / "2) Tea": a row index, not a quantity
  let qty: number | null = null;
  const lead = l.match(/^(\d{1,3})\s*[x×*]\s*/i) ?? l.match(/^(\d{1,2})\s+(?=[a-z])/i); // "2 x Momo", "2x Momo", "2 Momo"
  const bare = !!lead && !/[x×*]/i.test(lead[0]); // "1 Chicken Momo 2 250 500": maybe a row number, see the columns below
  if (lead) { qty = +lead[1]; l = l.slice(lead[0].length).replace(/^\d{1,3}[.),]\s*(?=\p{L})/u, ''); } // "1 x 04. Hookah" / "04.Hookah" / "04, Hookah": a menu code
  const toks = tokens(l);
  const last = toks.at(-1);
  if (!last || !endsWithAmount(l, last)) return null;
  const nums = toks.filter((t) => !/^\d{6,}$/.test(t.raw) || t === last); // long ids aren't qty/rate
  let price = last.value;
  const before = nums.slice(0, -1);
  if ((qty === null || bare) && before.length >= 2) {
    // "qty rate amount" columns; the printed line total is kept even when qty × rate differs (qty stays informational)
    const q = before.at(-2)!, rate = before.at(-1)!;
    const colQty = q.value % 100 === 0 && q.value <= 99900 && !q.raw.includes('.') ? q.value / 100 : null;
    if (colQty !== null && (qty === null || colQty * rate.value === price)) qty = colQty;
  } else if (qty === null && before.length === 1) {
    const q = before[0];
    const between = l.slice(q.end, last.start);
    if (/[x×@*]/i.test(between)) {
      // "Momo 2 x 150" (unit price only) vs "Momo 2 x 150 300" handled above
      if (q.value % 100 === 0 && q.value <= 99900) { qty = q.value / 100; price = qty * last.value; }
    } else if (q.value % 100 === 0 && q.value <= 9900 && !q.raw.includes('.') && q.value < last.value) qty = q.value / 100;
  }
  const tail = l.match(/\b[x×]\s*(\d{1,2})\b/i); // "Momo x2 500"
  if (qty === null && tail) qty = +tail[1];
  const firstNum = toks.find((t) => t === nums[0])?.start ?? last.start;
  const name = l.slice(0, Math.min(firstNum, last.start)).replace(CUR_MARK, '').replace(/\b[x×]\s*\d{0,2}\s*$|[@:*.\-–=|]+\s*$/gi, '').replace(/\s+/g, ' ').trim();
  if (letters(name) < 2 || price <= 0) return null;
  // "Void Momo -150" / "Momo 150-": a cancelled line ("Chicken Roll-150" is a separator, not a sign), returned with a negative price
  const negative = (/[-−]/.test(l[last.start - 1] ?? '') && /^\s?$/.test(l[last.start - 2] ?? '')) || /^\s*[-−]/.test(l.slice(last.end)) || /\bvoid(ed)?\b/i.test(name);
  return { name: name.slice(0, 80), quantity: qty && qty > 0 ? qty : 1, price: negative ? -price : price };
}

export function parseReceipt(input: string | string[], opts: { fallbackCurrency?: Currency | null } = {}): ParsedReceipt {
  const raw = (Array.isArray(input) ? input.flatMap((x) => String(x).split(/\r?\n/)) : String(input).split(/\r?\n/)).slice(0, MAX_LINES);
  let lines = raw.map(cleanOcrLine).map(normalizeMoney).filter(Boolean);
  const warnings: string[] = [];
  const currency = detectCurrency(lines.join('\n'), opts.fallbackCurrency ?? null);

  // ML Kit often returns a receipt as columns: all the labels, then all the prices. Re-pair them.
  const amountOnly = (l: string) => { const t = tokens(l); return t.length === 1 && letters(l.replace(CUR_MARK, '')) === 0 && endsWithAmount(l, t[0]); };
  // Apple Vision returns each row as label line, then its price line ("1 x Black Tea" / "Rs.30.00", "TOTAL" / ": Rs.1340.00").
  // Join such pairs. Only when they alternate: a run of labels followed by a run of prices is the column layout below.
  const label = (l: string) => letters(l) >= 2 && !tokens(l).some((t) => endsWithAmount(l, t)) && !['ignore', 'header'].includes(classify(l).kind ?? '') && !/^[:;]/.test(l);
  lines = lines.reduce<string[]>((out, l, i) => {
    const value = l.replace(/^[:;]\s*/, '');
    if (amountOnly(value) && i > 0 && label(lines[i - 1]) && !(i > 1 && label(lines[i - 2])) && !amountOnly(lines[i + 1] ?? '')) out[out.length - 1] = `${lines[i - 1]} ${value}`;
    else out.push(l);
    return out;
  }, []);
  // a bare "Rs. 30.00" has letters too, but it's a price, not a row with its name on it
  const inline = lines.filter((l) => letters(l.replace(CUR_MARK, '')) >= 2 && endsWithAmount(l, tokens(l).at(-1)) && classify(l).kind === null).length;
  if (!inline) {
    const firstAmount = lines.findIndex(amountOnly);
    // a label may carry a quantity ("2 x Milk Tea"), just no price at its end
    const isLabel = (l: string) => letters(l) >= 2 && !tokens(l).some((t) => endsWithAmount(l, t)) && !['ignore', 'header'].includes(classify(l).kind ?? '');
    const labels = lines.slice(0, Math.max(firstAmount, 0)).map((l, i) => ({ l, i })).filter(({ l }) => isLabel(l));
    // only the price column itself: a "Total" label below it pairs with the amount after it, not with an item
    let runEnd = Math.max(firstAmount, 0);
    while (runEnd < lines.length && amountOnly(lines[runEnd])) runEnd++;
    const amounts = lines.slice(Math.max(firstAmount, 0), runEnd);
    const rest = lines.slice(runEnd).flatMap((l, k, xs) => (amountOnly(l) && k > 0 && !tokens(xs[k - 1]).length && classify(xs[k - 1]).kind ? [] : [amountOnly(xs[k + 1] ?? '') && !tokens(l).length && classify(l).kind ? `${l} ${xs[k + 1]}` : l]));
    // The item names are the labels right above the price column. Key/value headers above them ("TAKEN BY",
    // "STATUS") are labels too, so prefer the unbroken run that ends at the prices; else drop up to 3 leading
    // labels (the merchant name) until the counts line up.
    let runStart = Math.max(firstAmount, 0);
    while (runStart > 0 && isLabel(lines[runStart - 1])) runStart--;
    const run = labels.filter(({ i }) => i >= runStart);
    const extra = labels.length - amounts.length;
    const source = run.length >= amounts.length ? run.slice(run.length - amounts.length) : extra >= 0 && extra <= 3 ? labels.slice(extra) : null;
    if (amounts.length && source) {
      const used = source;
      lines = [...lines.slice(0, used[0]?.i ?? 0).filter((l) => !amountOnly(l)), ...used.map(({ l }, k) => `${l} ${amounts[k]}`), ...rest];
      warnings.push('The prices were printed apart from the item names. Check each item got the right price');
    }
  }

  let merchant: string | null = null;
  for (const l of lines.slice(0, 5)) {
    const name = l.replace(/[^\p{L}\p{M}\p{N}&'’ ().-]/gu, '').trim();
    if (letters(name) >= 3 && !BOILERPLATE.test(name) && classify(l).kind === null && !hasDate(l) && !/\d{5,}/.test(l) && !tokens(l).some((t) => endsWithAmount(l, t))) {
      merchant = name.slice(0, 80);
      break;
    }
  }
  const { date, bs } = detectDate(lines, currency);
  if (!date && bs) warnings.push('The date looks like Bikram Sambat (BS); enter the AD date yourself');

  const items: ReceiptLine[] = [];
  let subtotal: number | null = null, tax: number | null = null, serviceCharge: number | null = null, discount: number | null = null;
  let total: number | null = null, totalPriority = -1;
  let afterTotals = false, inItems = false;
  let wrapped: string | null = null; // a name line with no price, waiting for the line that carries its price
  for (const l of lines) {
    const { kind, priority } = classify(l);
    const t = tokens(l).at(-1);
    const amt = t && endsWithAmount(l, t) ? t.value : null;
    const prev = wrapped;
    wrapped = null;
    if (kind === 'header') inItems = true;
    if (kind === 'header' || kind === 'ignore' || (hasDate(l) && kind === null)) continue;
    if (/^[:;]/.test(l)) continue; // "ORDER ID" ... ": ORD-10395": the value column of key/value pairs, never an item
    if (kind === null) {
      if (afterTotals) continue;
      const own = parseItem(l);
      // a long name wrapped onto two lines: "Rice 25kg" / "2 x 150.00 300.00" (price line has no name), or, once the
      // item rows have started, "Chicken Tandoori Pizza" / "Large 1 1,050.00" ("+ cheese" style modifier lines excluded)
      const it = (prev && amt !== null && (!own || (inItems && !/^[+\-*>]/.test(prev))) ? parseItem(`${prev} ${l}`) : null) ?? own;
      if (!it && amt === null && letters(l) >= 2) wrapped = l;
      if (it) inItems = true;
      if (it && it.price < 0) {
        // cancels an earlier line of that price, else it's a discount
        const k = items.findLastIndex((x) => x.price === -it.price);
        if (k >= 0) items.splice(k, 1);
        else discount = (discount ?? 0) - it.price;
      } else if (it) items.push(it);
      continue;
    }
    if (amt === null) continue;
    afterTotals = true;
    if (kind === 'subtotal') subtotal ??= amt;
    else if (kind === 'tax') tax = (tax ?? 0) + amt; // CGST + SGST
    else if (kind === 'service') serviceCharge = (serviceCharge ?? 0) + amt;
    else if (kind === 'discount') discount = (discount ?? 0) + amt;
    else if (kind === 'total' && priority >= totalPriority) { total = amt; totalPriority = priority; }
  }

  const itemsSum = items.reduce((a, i) => a + i.price, 0);
  const base = subtotal ?? itemsSum;
  const expected = base + (tax ?? 0) + (serviceCharge ?? 0) - (discount ?? 0);
  if (!items.length) warnings.push('No items found; add them by hand');
  if (subtotal !== null && items.length && subtotal !== itemsSum) warnings.push('The items don’t add up to the printed subtotal');
  if (total === null) {
    if (base > 0) { total = expected; warnings.push('No total found; it was calculated from the items'); }
    else warnings.push('No total found');
  } else if (total !== expected && (items.length || subtotal !== null)) {
    const n = (v: number) => (v / 100).toLocaleString('en-IN', { minimumFractionDigits: v % 100 ? 2 : 0, maximumFractionDigits: 2 });
    warnings.push(`The printed total ${n(total)} doesn’t match items + tax + service − discount (${n(expected)}). Check the prices against the photo`);
  }
  if (!currency) warnings.push('Currency not recognised');
  if (!date && !bs) warnings.push('No date found');
  return { merchant, date, currency, items, subtotal, tax, serviceCharge, discount, total, warnings };
}
