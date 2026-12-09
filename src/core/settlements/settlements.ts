import type { Settlement, SettlementStatus } from '../types/index.ts';

/** Rows saved before the confirmation workflow have no status: they were final. */
export const statusOf = (s: Pick<Settlement, 'status'>): SettlementStatus => s.status ?? 'confirmed';
export const isConfirmed = (s: Pick<Settlement, 'status'>) => statusOf(s) === 'confirmed';

/**
 * Status a newly recorded payment starts with (mirrors the settlements_insert RLS policy):
 * - the recipient records money they received -> confirmed;
 * - the recipient is a guest, who has no account and can't confirm -> confirmed by whoever records it;
 * - otherwise (the debtor's "I've paid", or a third group member) -> pending until the recipient confirms.
 */
export function initialStatus(me: string, toId: string, toIsGuest: boolean): SettlementStatus {
  return toId === me || toIsGuest ? 'confirmed' : 'pending';
}

/** Only the recipient confirms or rejects, and only while pending. */
export const canRespond = (me: string, s: Settlement) => s.toId === me && statusOf(s) === 'pending';

export function respond(s: Settlement, me: string, accept: boolean, at: string): Settlement {
  if (!canRespond(me, s)) throw new Error('Only the recipient can confirm or reject a pending payment');
  return accept ? { ...s, status: 'confirmed', confirmedAt: at, rejectedAt: undefined } : { ...s, status: 'rejected', rejectedAt: at, confirmedAt: undefined };
}

/** Status sent when pushing a payment I recorded. A legacy row queued offline has none: derive it like a new one. */
export const pushStatus = (s: Pick<Settlement, 'status' | 'toId'>, me: string, toIsGuest: boolean): SettlementStatus =>
  s.status ?? initialStatus(me, s.toId, toIsGuest);
