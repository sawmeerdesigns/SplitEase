import type { Expense, Group, Settlement } from '../types/index.ts';
import { groupBalances, groupData } from '../balances/balances.ts';
import { pairwiseDebts } from '../debt-simplification/debtSimplifier.ts';
import { formatMoney } from '../money/currency.ts';

/**
 * Has the money from this expense been settled? Group: every participant's group balance is zero.
 * Non-group: no outstanding pairwise debt (same currency) between any two of its participants.
 */
export function expenseSettled(d: { expenses: Expense[]; settlements: Settlement[] }, e: Expense): boolean {
  const people = new Set([...e.payers, ...e.splits].map((s) => s.userId));
  if (e.groupId) {
    const bal = groupBalances(d, e.groupId);
    return [...people].every((id) => !bal[id]);
  }
  const solo = groupData(d, null);
  const ts = pairwiseDebts(solo.expenses.filter((x) => x.currency === e.currency), solo.settlements.filter((s) => s.currency === e.currency));
  return !ts.some((t) => people.has(t.from) && people.has(t.to));
}

/**
 * The calendar date of an ISO timestamp in local time (YYYY-MM-DD). offsetMin: minutes east of UTC; defaults
 * to the device's offset at that instant (pass one for deterministic tests).
 */
export const localDate = (iso: string, offsetMin = -new Date(iso).getTimezoneOffset()) =>
  new Date(Date.parse(iso) + offsetMin * 60000).toISOString().slice(0, 10);

/**
 * Plain-text summary for the share sheet. Only what the expense screen already shows (no emails, notes,
 * comments or receipt). `name` resolves an id to a display name; ids it can't resolve read "Someone".
 */
export function expenseSummaryText(e: Expense, ctx: { group?: Pick<Group, 'name'> | null; name: (id: string) => string | undefined; settled: boolean; tzOffsetMin?: number }): string {
  const nm = (id: string) => ctx.name(id) || 'Someone';
  const money = (v: number) => formatMoney(v, e.currency);
  const owes = pairwiseDebts([e]);
  const lines = [
    `${e.description}${e.deletedAt ? ' (deleted)' : ''}`,
    `Group: ${ctx.group?.name ?? 'Non-group expense'}`,
    `Total: ${money(e.amount)} ${e.currency}${e.originalCurrency !== e.currency ? ` (entered as ${formatMoney(e.originalAmount, e.originalCurrency)} ${e.originalCurrency})` : ''}`,
    `Date: ${localDate(e.date, ctx.tzOffsetMin)}`,
    `Paid by: ${e.payers.filter((p) => p.amount).map((p) => (e.payers.length > 1 ? `${nm(p.userId)} ${money(p.amount)}` : nm(p.userId))).join(', ')}`,
    `Participants: ${e.splits.map((s) => nm(s.userId)).join(', ')}`,
    '',
    'Shares:',
    ...e.splits.map((s) => `- ${nm(s.userId)}: ${money(s.amount)}`),
    '',
    'Who owes whom:',
    ...(owes.length ? owes.map((t) => `- ${nm(t.from)} owes ${nm(t.to)} ${money(t.amount)}`) : ['- Nobody owes anything for this expense']),
    '',
    `Status: ${ctx.settled ? 'Settled up' : 'Not settled yet'}`,
    '',
    'Shared from SplitEase',
  ];
  return lines.join('\n');
}
