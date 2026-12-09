import type { Category, Currency, ItemSplit, SplitMode } from '@/core/types';
import { uid } from '@/core/ids/id';

/** A suggested expense handed to the Add Expense form (receipt scan, assistant "Edit Split"). Never saved by itself. */
export interface ExpensePrefill {
  source: 'receipt' | 'assistant';
  description?: string;
  category?: Category;
  amount?: number; // minor units, in `currency`
  currency?: Currency;
  groupId?: string | null;
  friendIds?: string[];
  payerId?: string;
  mode?: SplitMode;
  /** per person: shares (count) or exact (minor units) */
  values?: Record<string, number>;
  included?: Record<string, boolean>;
  itemSplit?: ItemSplit;
  receiptUri?: string | null;
  day?: string; // YYYY-MM-DD
}

// ponytail: in-memory only (a reload drops it and the form opens empty); large data like receipt images
// stays out of the URL. Keyed and never consumed, so React StrictMode's double render reads the same entry.
const pending = new Map<string, ExpensePrefill>();
export function putPrefill(p: ExpensePrefill): string {
  const key = uid();
  pending.clear(); // only the latest hand-off matters
  pending.set(key, p);
  return key;
}
export const getPrefill = (key: string | undefined) => (key ? pending.get(key) ?? null : null);
