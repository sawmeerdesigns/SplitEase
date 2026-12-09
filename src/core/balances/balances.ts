import type { Currency, Expense, Group, Settlement, Transfer } from '../types/index.ts';
import { netBalances, pairwiseDebts, simplifyDebts } from '../debt-simplification/debtSimplifier.ts';
import { fxRate } from '../money/currency.ts';
import { convertAmount } from '../splitting/splitCalculator.ts';
import { isConfirmed } from '../settlements/settlements.ts';

type Data = { expenses: Expense[]; settlements: Settlement[] };

const live = (es: Expense[]) => es.filter((e) => !e.deletedAt);

/** Live expenses and *confirmed* settlements: pending or rejected payments never move a balance. */
export function groupData(d: Data, groupId: string | null) {
  return {
    expenses: live(d.expenses).filter((e) => e.groupId === groupId),
    settlements: d.settlements.filter((s) => s.groupId === groupId && isConfirmed(s)),
  };
}

export const groupBalances = (d: Data, groupId: string) => {
  const g = groupData(d, groupId);
  return netBalances(g.expenses, g.settlements);
};

/** Who-pays-whom list shown in a group, honouring its Simplify Debts toggle. */
export function groupTransfers(d: Data, group: Group): Transfer[] {
  const g = groupData(d, group.id);
  return group.simplifyDebts ? simplifyDebts(netBalances(g.expenses, g.settlements)) : pairwiseDebts(g.expenses, g.settlements);
}

export interface FriendLine { groupId: string | null; amount: number; currency: Currency } // + = friend owes me

/**
 * Per-friend net across all groups + non-group expenses, rolled up into `display` currency.
 * Group lines come from that group's transfer list; non-group lines are pairwise per currency.
 */
export function friendBalances(d: Data, groups: Group[], me: string, display: Currency) {
  const out: Record<string, { total: number; lines: FriendLine[] }> = {};
  const push = (friend: string, line: FriendLine) => {
    const f = (out[friend] ??= { total: 0, lines: [] });
    f.lines.push(line);
    f.total += convertAmount(line.amount, fxRate(line.currency, display));
  };
  for (const g of groups) {
    for (const t of groupTransfers(d, g)) {
      if (t.to === me) push(t.from, { groupId: g.id, amount: t.amount, currency: g.currency });
      if (t.from === me) push(t.to, { groupId: g.id, amount: -t.amount, currency: g.currency });
    }
  }
  const solo = groupData(d, null);
  const currencies = new Set<Currency>([...solo.expenses.map((e) => e.currency), ...solo.settlements.map((s) => s.currency)]);
  for (const cur of currencies) {
    const ts = pairwiseDebts(solo.expenses.filter((e) => e.currency === cur), solo.settlements.filter((s) => s.currency === cur));
    for (const t of ts) {
      if (t.to === me) push(t.from, { groupId: null, amount: t.amount, currency: cur });
      if (t.from === me) push(t.to, { groupId: null, amount: -t.amount, currency: cur });
    }
  }
  return out;
}

/** My share of spending (what I consumed, not what I paid), in `display` currency. */
export function mySpending(expenses: Expense[], me: string, display: Currency) {
  return live(expenses).flatMap((e) => {
    const mine = e.splits.find((s) => s.userId === me)?.amount ?? 0;
    return mine ? [{ category: e.category, date: e.date, amount: convertAmount(mine, fxRate(e.currency, display)) }] : [];
  });
}
