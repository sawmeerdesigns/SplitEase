import type { Currency, Expense, Group, Settlement, User } from '../types/index.ts';
import { friendBalances, groupBalances, groupData, groupTransfers } from '../balances/balances.ts';
import { allocate } from '../splitting/splitCalculator.ts';

/**
 * What a public balance link shows (Group → Share, Friend → Share): who had what, what each person owes or
 * gets back, and who pays whom. Display names only: no ids, emails, notes, comments or receipts.
 * Built on the sharer's device from the same balance maths as the app, then published as a snapshot that
 * the app refreshes after every sync.
 */
export interface SharedItem { name: string; /** "2 of 4" when the item was split by portions */ portions: string | null; amount: number }
export interface SharedExpense { title: string; date: string; /** this person's share */ amount: number; items: SharedItem[] }
export interface SharedPerson { name: string; /** + gets back, − owes, 0 settled */ net: number; had: SharedExpense[] }
export interface SharedTransfer { from: string; to: string; amount: number }
export interface BalanceShare {
  v: 1;
  kind: 'group' | 'friend';
  title: string;
  /** the person who shared the link */
  sharer: string;
  currency: Currency;
  people: SharedPerson[];
  transfers: SharedTransfer[];
  /** friend links: the per-group part of the balance (+ = the friend owes the sharer) */
  groups: { name: string; amount: number; currency: Currency }[];
}

const MAX_EXPENSES = 60; // per person, newest first: keeps the payload small on long-running groups

/** One person's lines on one expense: item by item for bills split by item, else their share. */
export function personLines(e: Expense, userId: string): SharedExpense | null {
  const share = e.splits.find((s) => s.userId === userId)?.amount ?? 0;
  if (!share) return null;
  const line: SharedExpense = { title: e.description, date: e.date.slice(0, 10), amount: share, items: [] };
  // item prices are in the bill's own currency; only list them when that's the expense currency too
  if (e.itemSplit && e.originalCurrency === e.currency) {
    for (const it of e.itemSplit.items) {
      const who = it.assignees.filter((a) => a.weight > 0);
      const k = who.findIndex((a) => a.userId === userId);
      if (k < 0) continue;
      const total = who.reduce((a, x) => a + x.weight, 0);
      const amount = allocate(it.price, who.map((a) => a.weight))[k];
      const portions = who.length > 1 || it.quantity > 1 ? `${who[k].weight} of ${Math.max(total, Math.round(it.quantity))}` : null;
      line.items.push({ name: it.name || 'Item', portions, amount });
    }
    const extras = share - line.items.reduce((a, i) => a + i.amount, 0);
    const { tax, serviceCharge } = e.itemSplit;
    const added = tax && serviceCharge ? 'Tax and service charge' : tax ? 'Tax' : 'Service charge';
    if (extras) line.items.push({ name: extras > 0 ? added : 'Discount', portions: null, amount: extras });
  }
  return line;
}

const newest = (a: Expense, b: Expense) => b.date.localeCompare(a.date);

/** Whole group: every member's lines, net balance and the group's who-pays-whom list. */
export function groupShare(d: { expenses: Expense[]; settlements: Settlement[] }, group: Group, users: User[], me: string): BalanceShare {
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? 'Someone';
  const { expenses } = groupData(d, group.id);
  const bal = groupBalances(d, group.id);
  const people = group.memberIds.map((id) => ({
    name: name(id),
    net: bal[id] ?? 0,
    had: [...expenses].sort(newest).flatMap((e) => personLines(e, id) ?? []).slice(0, MAX_EXPENSES),
  }));
  return {
    v: 1, kind: 'group', title: group.name, sharer: name(me), currency: group.currency, groups: [],
    people,
    transfers: groupTransfers(d, group).map((t) => ({ from: name(t.from), to: name(t.to), amount: t.amount })),
  };
}

/**
 * You and one friend: the same total the Friends tab shows (all groups + non-group, in `display`), the
 * per-group parts, and every bill you were both in, item by item.
 */
export function friendShare(d: { expenses: Expense[]; settlements: Settlement[] }, groups: Group[], users: User[], me: string, friendId: string, display: Currency): BalanceShare {
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? 'Someone';
  const f = friendBalances(d, groups, me, display)[friendId] ?? { total: 0, lines: [] };
  // every bill you were both in, group or not (in the link's currency, so the amounts add up as shown)
  const inIt = (e: Expense, id: string) => [...e.payers, ...e.splits].some((s) => s.userId === id);
  const solo = d.expenses.filter((e) => !e.deletedAt && e.currency === display && inIt(e, friendId) && inIt(e, me)).sort(newest);
  const had = (id: string) => solo.flatMap((e) => personLines(e, id) ?? []).slice(0, MAX_EXPENSES);
  return {
    v: 1, kind: 'friend', title: `${name(me)} and ${name(friendId)}`, sharer: name(me), currency: display,
    people: [{ name: name(me), net: f.total, had: had(me) }, { name: name(friendId), net: -f.total, had: had(friendId) }],
    transfers: f.total > 0 ? [{ from: name(friendId), to: name(me), amount: f.total }] : f.total < 0 ? [{ from: name(me), to: name(friendId), amount: -f.total }] : [],
    groups: f.lines.filter((l) => l.groupId).map((l) => ({ name: groups.find((g) => g.id === l.groupId)?.name ?? 'A group', amount: l.amount, currency: l.currency })),
  };
}

/**
 * Who gets paid on this link (ids, for the sharer's device only): the people the money goes to, i.e. who paid
 * the bills. Each one's payment QR shows on the page, so friends pay them directly.
 */
export function sharePayees(d: { expenses: Expense[]; settlements: Settlement[] }, groups: Group[], me: string, kind: 'group' | 'friend', subjectId: string, display: Currency): string[] {
  if (kind === 'group') {
    const g = groups.find((x) => x.id === subjectId);
    return g ? [...new Set(groupTransfers(d, g).map((t) => t.to))] : [];
  }
  const total = friendBalances(d, groups, me, display)[subjectId]?.total ?? 0;
  return total > 0 ? [me] : total < 0 ? [subjectId] : [];
}

/** Plain-text version for the share sheet when there's no link (demo, or offline). */
export function balanceShareText(s: BalanceShare, money: (v: number) => string): string {
  return [
    s.title,
    '',
    ...(s.transfers.length ? s.transfers.map((t) => `${t.from} pays ${t.to} ${money(t.amount)}`) : ['Everyone is settled up']),
    '',
    'Shared from fracX',
  ].join('\n');
}
