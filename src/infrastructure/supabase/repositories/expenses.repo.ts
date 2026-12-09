import { isRejection } from '@/core/sync/syncMerge';
// eslint-disable-next-line import/no-restricted-paths -- follow-up: repository shows a UI notice (notify); return the result or emit an event instead
import { notify } from '@/shared/components/ui';
import { useStore } from '@/store';
import type { Expense, ItemSplit } from '@/core/types';
import { db, check } from './db';
import { uploadReceipt } from './storage.repo';

export async function pushExpense(me: string, e: Expense, who: (id: string) => Record<string, string>) {
  let receipt: string | null;
  try {
    receipt = await uploadReceipt(me, e);
  } catch (err) {
    if (!isRejection(err)) throw err; // offline: retry the whole expense later
    // The photo was refused (type, size): never let that roll back the expense itself.
    notify('Receipt not attached', `"${e.description}" was saved without its photo: ${(err as Error)?.message ?? err}`);
    receipt = null;
  }
  if (receipt !== e.receiptUri) useStore.getState().replaceData({ expenses: useStore.getState().expenses.map((x) => (x.id === e.id ? { ...x, receiptUri: receipt } : x)) });
  check(await db().rpc('save_expense', {
    e: {
      id: e.id, group_id: e.groupId, description: e.description, category: e.category, amount: e.amount, currency: e.currency,
      original_amount: e.originalAmount, original_currency: e.originalCurrency, exchange_rate: e.exchangeRate,
      split_mode: e.splitMode, split_inputs: e.splitInputs, payer_inputs: e.payerInputs ?? [], date: e.date, notes: e.notes, receipt_url: receipt,
      recurring: e.recurring, last_recurred_at: e.lastRecurredAt ?? null, deleted_at: e.deletedAt ?? null,
      // The itemised bill is validated and written in the same transaction (dropped when the mode isn't 'items').
      receipt: e.splitMode === 'items' && e.itemSplit && !e.deletedAt ? receiptPayload(e, e.itemSplit, who) : null,
    },
    payers: e.payers.map((p) => ({ ...who(p.userId), amount: p.amount })),
    splits: e.splits.map((p) => ({ ...who(p.userId), amount: p.amount })),
  }));
  // Photo removed: delete my copy so others can't keep downloading it. ponytail: one extra request per
  // photo-less push and only my own upload; track the previous path if another member's upload matters.
  if (!receipt) await db().storage.from('receipts').remove([`${me}/${e.id}.jpg`]).catch(() => {});
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function receiptPayload(e: Expense, s: ItemSplit, who: (id: string) => Record<string, string>) {
  return {
    merchant: s.merchant ?? '', subtotal: s.items.reduce((a, i) => a + i.price, 0), tax: s.tax, service_charge: s.serviceCharge, discount: s.discount,
    total: e.originalAmount, allocation: s.allocation, manual_extras: s.manualExtras,
    items: s.items.map((i) => ({
      id: UUID.test(i.id) ? i.id : null, name: i.name.trim() || 'Item', quantity: i.quantity, unit_price: Math.round(i.price / i.quantity), total_price: i.price,
      assignees: i.assignees.filter((a) => a.weight > 0).map((a) => ({ ...who(a.userId), portion: a.weight })),
    })),
  };
}
