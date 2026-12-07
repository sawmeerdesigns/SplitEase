import type { BillItem, Expense, Settlement, Share, SplitInput } from '../types/index.ts';

type Data = { groups: { id: string; memberIds: string[]; pendingMemberIds?: string[] }[]; expenses: Expense[]; settlements: Settlement[]; activity: { id: string; text: string }[] };

/** Merge `from`'s share into `to`'s (same expense can hold both): amounts add, totals stay exact. */
function mergeShares(xs: Share[], from: string, to: string): Share[] {
  const moved = xs.find((x) => x.userId === from);
  if (!moved) return xs;
  const target = xs.find((x) => x.userId === to);
  return target
    ? xs.filter((x) => x.userId !== from).map((x) => (x.userId === to ? { ...x, amount: x.amount + moved.amount } : x))
    : xs.map((x) => (x.userId === from ? { ...x, userId: to } : x));
}
function mergeInputs<T extends { userId: string }>(xs: T[], from: string, to: string): T[] {
  return xs.some((x) => x.userId === to) ? xs.filter((x) => x.userId !== from) : xs.map((x) => (x.userId === from ? { ...x, userId: to } : x));
}

/**
 * Local mirror of the link_guest() database function: every reference to the guest moves to the
 * account. A payment between the two becomes a self-payment (nets to zero) and is dropped; a payment
 * to the guest that the account didn't record becomes pending for the account to confirm.
 * Returns only the changed collections plus the ids that changed (to mark dirty for sync).
 */
export function linkGuestLocally<D extends Data>(d: D, guestId: string, profileId: string) {
  const changed = new Set<string>();
  const groups = d.groups.map((g) => {
    if (!g.memberIds.includes(guestId)) return g;
    changed.add(g.id);
    const swap = (ids: string[]) => [...new Set(ids.map((m) => (m === guestId ? profileId : m)))];
    return { ...g, memberIds: swap(g.memberIds), ...(g.pendingMemberIds && { pendingMemberIds: swap(g.pendingMemberIds) }) };
  });
  const expenses = d.expenses.map((e) => {
    const hit = [...e.payers, ...e.splits, ...e.splitInputs, ...(e.payerInputs ?? [])].some((x) => x.userId === guestId);
    if (!hit) return e;
    changed.add(e.id);
    return {
      ...e,
      payers: mergeShares(e.payers, guestId, profileId),
      splits: mergeShares(e.splits, guestId, profileId),
      splitInputs: mergeInputs<SplitInput>(e.splitInputs, guestId, profileId),
      payerInputs: e.payerInputs && mergeInputs(e.payerInputs, guestId, profileId),
      itemSplit: e.itemSplit && {
        ...e.itemSplit,
        // same as the receipt_assignments_follow_link trigger: portions add when both had the item
        items: e.itemSplit.items.map((it): BillItem => {
          const g = it.assignees.find((a) => a.userId === guestId);
          if (!g) return it;
          const t = it.assignees.find((a) => a.userId === profileId);
          return { ...it, assignees: t ? it.assignees.filter((a) => a !== g).map((a) => (a === t ? { ...a, weight: a.weight + g.weight } : a)) : it.assignees.map((a) => (a === g ? { ...a, userId: profileId } : a)) };
        }),
        manualExtras: mergeShares(e.itemSplit.manualExtras, guestId, profileId),
      },
    };
  });
  const self = (s: Settlement) => (s.fromId === guestId && s.toId === profileId) || (s.toId === guestId && s.fromId === profileId);
  // A payment to the guest was confirmed only because a guest can't confirm. The account must confirm
  // it itself (unless it recorded it), so it goes back to pending: nobody gets a payment they never confirmed.
  const settlements = d.settlements.filter((s) => !self(s)).map((s): Settlement =>
    s.fromId === guestId ? { ...s, fromId: profileId }
    : s.toId === guestId ? { ...s, toId: profileId, ...(s.createdBy !== profileId && { status: 'pending', confirmedAt: undefined }) }
    : s);
  const token = `@{${guestId}}`;
  const activity = d.activity.map((a) => (a.text.includes(token) ? { ...a, text: a.text.split(token).join(`@{${profileId}}`) } : a));
  return { groups: groups as D['groups'], expenses, settlements, activity: activity as D['activity'], changed: [...changed] };
}
