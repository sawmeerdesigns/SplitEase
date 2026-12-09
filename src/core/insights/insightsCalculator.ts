import type { Category, Currency, Expense, Group, Settlement } from '../types/index.ts';
import { friendBalances } from '../balances/balances.ts';
import { fxRate } from '../money/currency.ts';
import { convertAmount } from '../splitting/splitCalculator.ts';

type Data = { expenses: Expense[]; settlements: Settlement[]; groups: Group[] };

/** Every currency something is recorded in, most-used first (ties: code order), so the picker is stable. */
export function currenciesIn(d: Pick<Data, 'expenses' | 'settlements'>): Currency[] {
  const n = new Map<Currency, number>();
  for (const x of [...d.expenses.filter((e) => !e.deletedAt), ...d.settlements]) n.set(x.currency, (n.get(x.currency) ?? 0) + 1);
  return [...n.keys()].sort((a, b) => n.get(b)! - n.get(a)! || a.localeCompare(b));
}

export interface Insights {
  currency: Currency;
  converted: boolean;
  /** your share of spending (what you consumed) */
  yourShare: number;
  /** what you paid out */
  youPaid: number;
  byCategory: Partial<Record<Category, number>>;
  /** last 6 calendar months (local time), oldest first: your share */
  monthly: { year: number; month: number; value: number }[];
  /** total spending per group (null = non-group, only expenses you are in) */
  byGroup: { groupId: string | null; value: number }[];
  /** each person's share of all the expenses you can see */
  byPerson: { userId: string; value: number }[];
  /** outstanding balances: owed to you / you owe */
  owedToYou: number;
  youOwe: number;
  /** every payment in this currency you can see, newest first (pending and rejected included, with status) */
  settlements: Settlement[];
}

/**
 * Figures for one currency. Amounts in other currencies are left out unless `convert` is set, in which
 * case everything is converted at the reference rates (the screen labels this explicitly).
 * All sums are integer minor units.
 */
export function insightsFor(d: Data, me: string, currency: Currency, opts: { convert?: boolean; now?: Date } = {}): Insights {
  const now = opts.now ?? new Date();
  const amt = (minor: number, from: Currency): number | null =>
    from === currency ? minor : opts.convert ? convertAmount(minor, fxRate(from, currency)) : null;
  const live = d.expenses.filter((e) => !e.deletedAt && (opts.convert || e.currency === currency));

  const months = Array.from({ length: 6 }, (_, i) => {
    const m = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return { year: m.getFullYear(), month: m.getMonth(), value: 0 };
  });
  const out: Insights = {
    currency, converted: !!opts.convert, yourShare: 0, youPaid: 0, byCategory: {}, monthly: months, byGroup: [], byPerson: [],
    owedToYou: 0, youOwe: 0, settlements: [],
  };
  const groupTotals = new Map<string | null, number>();
  const people = new Map<string, number>();
  for (const e of live) {
    const share = amt(e.splits.find((s) => s.userId === me)?.amount ?? 0, e.currency)!;
    const paid = amt(e.payers.find((p) => p.userId === me)?.amount ?? 0, e.currency)!;
    out.yourShare += share;
    out.youPaid += paid;
    if (share) {
      out.byCategory[e.category] = (out.byCategory[e.category] ?? 0) + share;
      const dt = new Date(e.date);
      const slot = months.find((m) => m.year === dt.getFullYear() && m.month === dt.getMonth());
      if (slot) slot.value += share;
    }
    if (e.groupId || share || paid) groupTotals.set(e.groupId, (groupTotals.get(e.groupId) ?? 0) + amt(e.amount, e.currency)!);
    for (const s of e.splits) people.set(s.userId, (people.get(s.userId) ?? 0) + amt(s.amount, e.currency)!);
  }
  out.byGroup = [...groupTotals].map(([groupId, value]) => ({ groupId, value })).sort((a, b) => b.value - a.value);
  out.byPerson = [...people].map(([userId, value]) => ({ userId, value })).filter((p) => p.value).sort((a, b) => b.value - a.value);

  for (const f of Object.values(friendBalances(d, d.groups, me, currency))) {
    for (const l of f.lines) {
      const v = amt(l.amount, l.currency);
      if (v === null) continue;
      if (v > 0) out.owedToYou += v;
      else out.youOwe -= v;
    }
  }
  out.settlements = d.settlements.filter((s) => opts.convert || s.currency === currency).sort((a, b) => b.date.localeCompare(a.date));
  return out;
}

/** Owed / owe / net per currency, from friendBalances() lines. Never adds two currencies together. */
export function totalsByCurrency(fb: ReturnType<typeof friendBalances>) {
  const m = new Map<Currency, { currency: Currency; owed: number; owe: number; net: number }>();
  for (const f of Object.values(fb)) {
    for (const l of f.lines) {
      const t = m.get(l.currency) ?? { currency: l.currency, owed: 0, owe: 0, net: 0 };
      if (l.amount > 0) t.owed += l.amount;
      else t.owe -= l.amount;
      t.net += l.amount;
      m.set(l.currency, t);
    }
  }
  return [...m.values()].sort((a, b) => b.owed + b.owe - (a.owed + a.owe));
}
