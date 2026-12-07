import type { Share, Transfer } from '../types/index.ts';
import { allocate } from './splitCalculator.ts';

type ExpenseLike = { payers: Share[]; splits: Share[] };
type SettlementLike = { fromId: string; toId: string; amount: number };

/** Net balance per user in minor units. Positive = is owed money, negative = owes. Always sums to 0. */
export function netBalances(expenses: ExpenseLike[], settlements: SettlementLike[] = []): Record<string, number> {
  const bal: Record<string, number> = {};
  const add = (id: string, v: number) => (bal[id] = (bal[id] ?? 0) + v);
  for (const e of expenses) {
    e.payers.forEach((p) => add(p.userId, p.amount));
    e.splits.forEach((s) => add(s.userId, -s.amount));
  }
  for (const s of settlements) {
    add(s.fromId, s.amount);
    add(s.toId, -s.amount);
  }
  return bal;
}

/**
 * Greedy min-cash-flow: repeatedly settle the largest debtor against the largest creditor.
 * Integer-only; ties broken by user id so output is deterministic. At most n-1 transfers.
 */
export function simplifyDebts(balances: Record<string, number>): Transfer[] {
  const cmp = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);
  const creditors = Object.entries(balances).filter(([, v]) => v > 0);
  const debtors = Object.entries(balances).filter(([, v]) => v < 0).map(([k, v]) => [k, -v] as [string, number]);
  const out: Transfer[] = [];
  while (creditors.length && debtors.length) {
    creditors.sort(cmp);
    debtors.sort(cmp);
    const c = creditors[0], d = debtors[0];
    const amt = Math.min(c[1], d[1]);
    out.push({ from: d[0], to: c[0], amount: amt });
    c[1] -= amt;
    d[1] -= amt;
    if (c[1] === 0) creditors.shift();
    if (d[1] === 0) debtors.shift();
  }
  return out;
}

/**
 * Un-simplified "who owes whom" — each person's share is owed to the payers in proportion
 * to what they paid. Netted per pair; settlements reduce the pair directly.
 */
export function pairwiseDebts(expenses: ExpenseLike[], settlements: SettlementLike[] = []): Transfer[] {
  const owe = new Map<string, number>(); // key "debtor|creditor"
  const add = (from: string, to: string, v: number) => {
    if (from === to || v === 0) return;
    const k = `${from}|${to}`;
    owe.set(k, (owe.get(k) ?? 0) + v);
  };
  for (const e of expenses) {
    const weights = e.payers.map((p) => p.amount);
    for (const s of e.splits) {
      allocate(s.amount, weights).forEach((part, i) => add(s.userId, e.payers[i].userId, part));
    }
  }
  for (const s of settlements) add(s.toId, s.fromId, s.amount); // payment flips debt direction

  const out: Transfer[] = [];
  const seen = new Set<string>();
  for (const k of [...owe.keys()].sort()) {
    const [a, b] = k.split('|');
    const pair = [a, b].sort().join('|');
    if (seen.has(pair)) continue;
    seen.add(pair);
    const net = (owe.get(`${a}|${b}`) ?? 0) - (owe.get(`${b}|${a}`) ?? 0);
    if (net > 0) out.push({ from: a, to: b, amount: net });
    if (net < 0) out.push({ from: b, to: a, amount: -net });
  }
  return out;
}
