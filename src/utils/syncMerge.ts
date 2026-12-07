import type { Expense, Group } from '../types/index.ts';

type Row = { id: string };

/** Server wins, except rows still dirty locally (edited during a sync): those keep the local copy for the next push. */
export function mergeRows<T extends Row>(server: T[], local: T[], dirty: Set<string>): T[] {
  return [...local.filter((x) => dirty.has(x.id)), ...server.filter((x) => !dirty.has(x.id))];
}

/**
 * Like mergeRows, plus comments: they are dirty by *comment* id, so a comment added while a sync is
 * in flight sits on a non-dirty expense. Re-attach such comments to the server copy so they aren't lost.
 */
export function mergeExpenses(server: Expense[], local: Expense[], dirty: Set<string>): Expense[] {
  const localById = new Map(local.map((e) => [e.id, e]));
  return mergeRows(server, local, dirty).map((e) => {
    if (dirty.has(e.id)) return e; // local copy already carries its comments
    const pending = (localById.get(e.id)?.comments ?? []).filter((c) => dirty.has(c.id) && !e.comments.some((s) => s.id === c.id));
    return pending.length ? { ...e, comments: [...e.comments, ...pending] } : e;
  });
}

/**
 * Did the server answer "no" (roll the change back) rather than fail to answer (keep it and retry)?
 * Rejections: Postgres data/constraint/permission/raised errors (22, 23, 42, P0), PostgREST client
 * errors (PGRST), or a 4xx status. Network failures, timeouts, rate limits and 5xx are transient.
 */
export function isRejection(err: unknown): boolean {
  const e = err as { code?: unknown; status?: unknown; statusCode?: unknown } | null;
  if (typeof e?.code === 'string' && /^(22|23|42|P0|PGRST)/.test(e.code)) return true;
  const status = Number(e?.status ?? e?.statusCode);
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

/**
 * Group members to push: only those added on this device since the last pull. Re-upserting the whole cached
 * list would let a stale copy (or a push snapshot taken just before a removal) re-add someone the server removed.
 */
export function membersToPush(g: Pick<Group, 'memberIds' | 'pendingMemberIds'>, isGuest: (id: string) => boolean) {
  const ids = (g.pendingMemberIds ?? []).filter((id) => g.memberIds.includes(id));
  return { users: ids.filter((id) => !isGuest(id)), guestIds: ids.filter(isGuest) };
}
