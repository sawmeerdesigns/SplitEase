import type { Expense, Group, Settlement, Share, User } from '../types';

/** What "JSON backup" downloads (Profile → Export). `meId` is missing on files made before import existed. */
export interface Backup {
  exportedAt?: string;
  meId?: string;
  users: User[];
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
}

export interface Imported {
  guests: User[];
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
}

/** Parse and sanity-check a backup file's text. Throws a message fit to show the user. */
export function parseBackup(text: string): Backup {
  let b: any;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t a fracX backup (it isn’t JSON)');
  }
  const lists = ['users', 'groups', 'expenses', 'settlements'] as const;
  if (!b || typeof b !== 'object' || lists.some((k) => !Array.isArray(b[k]))) throw new Error('That file isn’t a fracX backup. Use “JSON backup” under Export to make one');
  return b as Backup;
}

/** Whose backup it is: the saved `meId`, else whoever created the most guests / expenses / groups. */
export function backupOwner(b: Backup): string | undefined {
  if (b.meId) return b.meId;
  const n = new Map<string, number>();
  const bump = (id?: string) => id && n.set(id, (n.get(id) ?? 0) + 1);
  b.users.forEach((u) => bump(u.guest?.createdBy));
  b.expenses.forEach((e) => bump(e.createdBy));
  b.groups.forEach((g) => bump(g.createdBy));
  return [...n].sort((x, y) => y[1] - x[1])[0]?.[0];
}

/**
 * Copies a backup into another account. The backup's owner becomes `me`; everyone else becomes a new
 * guest of `me` (same name), because the importing account may not know them and payments to accounts
 * would need their confirmation. A guest can later be linked to a real account as usual.
 * Everything gets new ids, so importing twice makes a second copy instead of clashing.
 * Left out: deleted expenses, comments (written by other people), receipt photos and group photos
 * (signed URLs that expire), activity and notifications.
 */
export function importBackup(b: Backup, me: string, ctx: { newId: () => string; myEmail?: string; colorFor: (i: number) => string; note: string }): Imported {
  const owner = backupOwner(b);
  const ids = new Map<string, string>();
  const users = new Map(b.users.map((u) => [u.id, u]));
  const guests: User[] = [];
  const isMe = (id: string) => {
    const email = users.get(id)?.email;
    return id === owner || id === me || (!!ctx.myEmail && !!email && email.toLowerCase() === ctx.myEmail.toLowerCase());
  };
  const person = (id: string): string => {
    const known = ids.get(id);
    if (known) return known;
    const u = users.get(id);
    const next = isMe(id) ? me : ctx.newId();
    ids.set(id, next);
    if (next !== me) guests.push({ id: next, name: u?.name?.trim() || 'Someone', email: '', color: ctx.colorFor(guests.length), guest: { createdBy: me, note: ctx.note } });
    return next;
  };
  const share = (s: Share): Share => ({ ...s, userId: person(s.userId) });

  const live = b.expenses.filter((e) => !e.deletedAt);
  const groupIds = new Map(b.groups.map((g) => [g.id, ctx.newId()]));
  // Group expenses and payments may name people who later left the group: they come back as members,
  // or the server would refuse them.
  const extra = new Map<string, string[]>();
  const involve = (gid: string | null, people: string[]) => gid && extra.set(gid, [...(extra.get(gid) ?? []), ...people]);
  live.forEach((e) => involve(e.groupId, [...e.payers, ...e.splits].map((s) => s.userId)));
  b.settlements.forEach((s) => involve(s.groupId, [s.fromId, s.toId]));

  const groups = b.groups.map((g): Group => {
    const memberIds = [...new Set([...g.memberIds, ...(extra.get(g.id) ?? [])].map(person))];
    if (!memberIds.includes(me)) memberIds.unshift(me);
    return { ...g, id: groupIds.get(g.id)!, memberIds, pendingMemberIds: memberIds, createdBy: me, photo: undefined };
  });
  const gid = (id: string | null) => (id ? groupIds.get(id) ?? null : null);

  const expenses = live
    // A non-group expense must include you (it only lives between you and the people in it)
    .filter((e) => e.groupId ? groupIds.has(e.groupId) : [...e.payers, ...e.splits].some((s) => isMe(s.userId)))
    .map((e): Expense => ({
      ...e,
      id: ctx.newId(),
      groupId: gid(e.groupId),
      payers: e.payers.map(share),
      splits: e.splits.map(share),
      splitInputs: e.splitInputs.map((s) => ({ ...s, userId: person(s.userId) })),
      payerInputs: e.payerInputs?.map(share),
      itemSplit: e.itemSplit && {
        ...e.itemSplit,
        items: e.itemSplit.items.map((it) => ({ ...it, id: ctx.newId(), assignees: it.assignees.map((a) => ({ ...a, userId: person(a.userId) })) })),
        manualExtras: e.itemSplit.manualExtras.map(share),
      },
      receiptUri: null,
      comments: [],
      createdBy: me,
    }));

  const settlements = b.settlements
    .filter((s) => s.status !== 'rejected' && (s.groupId ? groupIds.has(s.groupId) : [s.fromId, s.toId].some(isMe)))
    .map((s): Settlement => ({
      // Everyone but you is a guest now, so a payment is final (confirmed) as recorded
      ...s, id: ctx.newId(), groupId: gid(s.groupId), fromId: person(s.fromId), toId: person(s.toId),
      status: 'confirmed', createdBy: me, confirmedAt: s.confirmedAt ?? s.date, rejectedAt: undefined,
    }))
    // The server takes "confirmed" only when the money went to you or to a guest: true for all but
    // a payment you made to yourself, which can't exist
    .filter((s) => s.fromId !== s.toId);

  return { guests, groups, expenses, settlements };
}
