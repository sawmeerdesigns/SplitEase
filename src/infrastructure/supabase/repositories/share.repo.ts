import type { SharedSummary } from '@/core/sharing/expenseSummary';
import { db, check } from './db';

/** Publishes a snapshot of an expense; returns the server-made token for its public link. Cloud accounts only. */
export async function publishSummary(expenseId: string, payload: SharedSummary): Promise<string> {
  const row = check(await db().from('shared_summaries').insert({ expense_id: expenseId, payload }).select('token').single()) as { token: string };
  return row.token;
}

/** Anyone, signed in or not: one summary by its token, or null (wrong token, revoked, or the expense was deleted). */
export async function fetchSharedSummary(token: string): Promise<(SharedSummary & { shared_at: string }) | null> {
  return check(await db().rpc('get_shared_summary', { p_token: token })) as (SharedSummary & { shared_at: string }) | null;
}
