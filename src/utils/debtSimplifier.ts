import type { Share, Transfer } from '../types/index.ts';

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
    for (const [from, to, v] of expenseFlows(e)) add(from, to, v);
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

/**
 * Who owes which payer for one expense: share x paid / total, rounded so that every split's row adds up
 * to its share AND every payer's column adds up to what they paid. Rounding each split on its own breaks
 * the columns, and the pairwise lines then stop matching net balances by a unit.
 */
function expenseFlows(e: ExpenseLike): [string, string, number][] {
  const total = BigInt(e.payers.reduce((a, p) => a + p.amount, 0));
  if (total <= 0n) return [];
  const cells = e.splits.flatMap((s, i) => e.payers.map((p, j) => {
    const n = BigInt(s.amount) * BigInt(p.amount);
    return { i, j, v: Number(n / total), r: n % total };
  }));
  const rowLeft = e.splits.map((s, i) => s.amount - cells.filter((c) => c.i === i).reduce((a, c) => a + c.v, 0));
  const colLeft = e.payers.map((p, j) => p.amount - cells.filter((c) => c.j === j).reduce((a, c) => a + c.v, 0));
  const give = (c: (typeof cells)[number], k: number) => { c.v += k; rowLeft[c.i] -= k; colLeft[c.j] -= k; };
  // Largest remainders first, then fill whatever is left so both margins are exact.
  for (const c of [...cells].sort((a, b) => (b.r > a.r ? 1 : b.r < a.r ? -1 : a.i - b.i || a.j - b.j))) {
    if (c.r > 0n && rowLeft[c.i] > 0 && colLeft[c.j] > 0) give(c, 1);
  }
  for (const c of cells) give(c, Math.max(0, Math.min(rowLeft[c.i], colLeft[c.j])));
  return cells.map((c) => [e.splits[c.i].userId, e.payers[c.j].userId, c.v]);
}
