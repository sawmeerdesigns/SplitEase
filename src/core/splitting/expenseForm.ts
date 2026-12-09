import type { Currency, SplitMode } from '../types/index.ts';
import { fxRate } from '../money/currency.ts';

/** Equal/adjust tick state. Editing a group expense: someone who joined since isn't on it unless ticked. */
export const isIncluded = (mode: SplitMode, ticked: boolean | undefined, editingGroupExpense: boolean) =>
  mode === 'equal' || mode === 'adjust' ? ticked ?? !editingGroupExpense : true;

/** Changing group: a scanned / described amount keeps its currency (rate to the new base); otherwise switch to the base. */
export const currencyOnScope = (prefillCurrency: Currency | undefined, current: Currency, base: Currency) =>
  prefillCurrency ? { currency: current, rate: String(fxRate(current, base)) } : { currency: base, rate: '1' };

/** Scan -> Add Expense keeps where it was opened from: a group, or a friend (no group). */
export const scanScope = (groupId: string | undefined, friendId: string | undefined) => ({
  prefill: { groupId: groupId ?? (friendId ? null : undefined), friendIds: !groupId && friendId ? [friendId] : undefined },
  params: groupId ? { groupId } : friendId ? { friendId } : {},
});

/** The signed URL only while it belongs to the expense's current photo (removed / replaced -> none). */
export const currentReceipt = (signed: { uri: string; url: string } | null, uri: string | null | undefined) =>
  signed && signed.uri === uri ? signed.url : null;
