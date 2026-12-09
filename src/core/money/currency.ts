import type { Currency } from '../types/index.ts';

export const CURRENCIES: { code: Currency; symbol: string; name: string }[] = [
  { code: 'NPR', symbol: 'Rs.', name: 'Nepalese Rupee' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
];

// ponytail: static reference rates (units per 1 USD). Every expense stores its own editable rate;
// these only seed that field and convert cross-currency totals. Swap for a live FX API if needed.
const PER_USD: Record<Currency, number> = { USD: 1, NPR: 136.5, INR: 85.3, EUR: 0.92, GBP: 0.79 };

/** 6 significant digits: NPR->USD stays 0.00732601, not a lossy 0.0073 (DB column is numeric(18,8)). */
export const fxRate = (from: Currency, to: Currency) => Number((PER_USD[to] / PER_USD[from]).toPrecision(6));

export const symbolOf = (c: Currency) => CURRENCIES.find((x) => x.code === c)!.symbol;

/** Format minor units: 240000 NPR -> "Rs. 2,400", 1050 USD -> "$10.50". */
export function formatMoney(minor: number, currency: Currency, opts: { sign?: boolean } = {}): string {
  const abs = Math.abs(minor);
  const major = Math.floor(abs / 100);
  const cents = abs % 100;
  const locale = currency === 'NPR' || currency === 'INR' ? 'en-IN' : 'en-US';
  const body = major.toLocaleString(locale) + (cents ? '.' + String(cents).padStart(2, '0') : '');
  const sign = minor < 0 ? '-' : opts.sign && minor > 0 ? '+' : '';
  const sym = symbolOf(currency);
  return `${sign}${sym}${sym.length > 1 ? ' ' : ''}${body}`;
}

/**
 * "12.5" -> 1250, "-3" -> -300. Parsed digit-by-digit (no float maths). Invalid input — more than
 * 2 decimals, exponents, letters, absurdly large — returns 0, which every caller treats as "not entered".
 */
export function parseMoney(text: string): number {
  let t = text.trim();
  if (/^-?\d*,\d{1,2}$/.test(t)) t = t.replace(',', '.'); // comma-decimal keypads (de, fr, es): "12,50" = 12.50
  const m = t.replace(/,/g, '').match(/^(-?)(\d*)(?:\.(\d{0,2}))?$/);
  if (!m || (!m[2] && !m[3])) return 0;
  const v = Number(m[2] || '0') * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  if (v > 1e13) return 0; // beyond any real expense; fits the bigint column; allocate() uses BigInt so it stays exact
  return m[1] && v ? -v : v;
}

export const minorToInput = (minor: number) => (minor ? (minor / 100).toString() : '');
