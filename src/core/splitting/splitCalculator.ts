import type { Share, SplitInput, SplitMode } from '../types/index.ts';

/**
 * Split an integer `total` across integer `weights` with the largest-remainder method.
 * Result always sums to exactly `total`; leftover units go to the largest fractional
 * parts, ties broken by input order — fully deterministic, no float drift.
 */
export function allocate(total: number, weights: number[]): number[] {
  if (!Number.isInteger(total) || total < 0) throw new Error('total must be a non-negative integer');
  const W = weights.reduce((a, b) => a + b, 0);
  if (W <= 0) return weights.map(() => 0);
  // BigInt when the weights are whole: total * w passes 2^53 for big totals and would drift by a unit.
  const exact = weights.every(Number.isInteger) && Number.isSafeInteger(W);
  const parts = weights.map((w) => {
    if (!exact) return { q: Math.floor((total * w) / W), r: (total * w) % W };
    const n = BigInt(total) * BigInt(w), d = BigInt(W);
    return { q: Number(n / d), r: Number(n % d) };
  });
  const base = parts.map((p) => p.q);
  let rem = total - base.reduce((a, b) => a + b, 0);
  const order = parts.map((p, i) => ({ i, frac: p.r })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; rem > 0; k++, rem--) base[order[k % order.length].i] += 1;
  return base;
}

export interface SplitResult {
  splits: Share[];
  /** exact: minor units left to assign; percent: percentage points left. 0 otherwise. */
  remaining: number;
  error: string | null;
}

const toBp = (pct: number) => Math.round(pct * 1000); // percent -> milli-percent (33.333% stays exact)

export function calculateSplit(total: number, mode: SplitMode, inputs: SplitInput[]): SplitResult {
  const people = inputs.filter((i) => i.included);
  if (total <= 0) return { splits: [], remaining: 0, error: 'Enter an amount greater than 0' };
  if (people.length === 0) return { splits: [], remaining: 0, error: 'Select at least one person' };
  const make = (amounts: number[]) =>
    people.map((p, i) => ({ userId: p.userId, amount: amounts[i] })).filter((s) => s.amount !== 0);

  switch (mode) {
    case 'equal':
      return { splits: make(allocate(total, people.map(() => 1))), remaining: 0, error: null };

    case 'exact': {
      const amounts = people.map((p) => Math.round(p.value));
      const remaining = total - amounts.reduce((a, b) => a + b, 0);
      if (amounts.some((a) => a < 0)) return { splits: [], remaining, error: 'Amounts cannot be negative' };
      return { splits: make(amounts), remaining, error: remaining === 0 ? null : 'Amounts must add up to the total' };
    }

    case 'percent': {
      const bps = people.map((p) => toBp(p.value));
      const left = 100000 - bps.reduce((a, b) => a + b, 0);
      const remaining = left / 1000;
      if (bps.some((b) => b < 0)) return { splits: [], remaining, error: 'Percentages cannot be negative' };
      if (left !== 0) return { splits: make(allocate(total, bps.map((b) => Math.max(b, 0)))), remaining, error: 'Percentages must add up to 100%' };
      return { splits: make(allocate(total, bps)), remaining: 0, error: null };
    }

    case 'shares': {
      const shares = people.map((p) => p.value);
      if (shares.some((s) => !Number.isInteger(s) || s < 0)) return { splits: [], remaining: 0, error: 'Shares must be whole numbers' };
      if (shares.every((s) => s === 0)) return { splits: [], remaining: 0, error: 'Give at least one share' };
      return { splits: make(allocate(total, shares)), remaining: 0, error: null };
    }

    case 'adjust': {
      const offsets = people.map((p) => Math.round(p.value));
      const base = total - offsets.reduce((a, b) => a + b, 0);
      if (base < 0) return { splits: [], remaining: base, error: 'Adjustments exceed the total' };
      const amounts = allocate(base, people.map(() => 1)).map((a, i) => a + offsets[i]);
      if (amounts.some((a) => a < 0)) return { splits: [], remaining: 0, error: 'An adjustment makes someone’s share negative' };
      return { splits: make(amounts), remaining: 0, error: null };
    }

    case 'items': // needs the item list: see calculateItemSplit() in itemSplit.ts
      return { splits: [], remaining: 0, error: 'Add items to split by item' };
  }
}

/** Minor units still unassigned among payers (0 = valid). */
export function payersRemaining(total: number, payers: Share[]): number {
  return total - payers.reduce((a, p) => a + p.amount, 0);
}

/** Convert minor units with an exchange rate, rounding half away from zero to the nearest unit. */
export function convertAmount(minor: number, rate: number): number {
  return Math.sign(minor) * Math.round(Math.abs(minor) * rate);
}

/** User ids that appear in payers/splits but are not among the expense's participants (must be empty to save). */
export function strangers(people: string[], ...lists: Share[][]): string[] {
  const allowed = new Set(people);
  return [...new Set(lists.flat().map((s) => s.userId).filter((id) => !allowed.has(id)))];
}
