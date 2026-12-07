// All money values are integer minor units (paisa / cents). Never floats.
export type Currency = 'NPR' | 'INR' | 'USD' | 'EUR' | 'GBP';
export type Category =
  | 'food' | 'transport' | 'utilities' | 'rent' | 'groceries'
  | 'entertainment' | 'shopping' | 'travel' | 'health' | 'general';
export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'adjust';
export type Recurrence = 'none' | 'weekly' | 'monthly';
export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Digital Wallet';

export interface User { id: string; name: string; email: string; color: string }

export interface Group {
  id: string;
  name: string;
  emoji: string;
  color: string;
  memberIds: string[];
  currency: Currency;
  simplifyDebts: boolean;
  createdAt: string;
}

export interface Share { userId: string; amount: number }

/** Raw per-person input for a split mode, kept so the expense can be re-edited. */
export interface SplitInput { userId: string; value: number; included: boolean }

export interface Comment { id: string; userId: string; text: string; at: string }

export interface Expense {
  id: string;
  groupId: string | null; // null = non-group (friends) expense
  description: string;
  category: Category;
  amount: number; // minor units, in `currency`
  currency: Currency; // group base currency
  originalAmount: number; // minor units, in originalCurrency
  originalCurrency: Currency;
  exchangeRate: number; // originalCurrency -> currency
  payers: Share[];
  splits: Share[];
  splitMode: SplitMode;
  splitInputs: SplitInput[];
  /** Payer amounts as typed, in originalCurrency (multi-payer re-edit is exact after conversion). */
  payerInputs?: Share[];
  date: string;
  notes: string;
  receiptUri: string | null;
  recurring: Recurrence;
  lastRecurredAt?: string;
  comments: Comment[];
  createdBy: string;
  deletedAt?: string; // soft delete so the audit log and sync keep a tombstone
}

export interface Settlement {
  id: string;
  groupId: string | null;
  fromId: string; // payer (debtor)
  toId: string; // receiver (creditor)
  amount: number;
  currency: Currency;
  method: PaymentMethod;
  date: string;
}

export type ActivityType =
  | 'expense_created' | 'expense_updated' | 'expense_deleted'
  | 'comment_added' | 'settlement' | 'group_created' | 'group_updated' | 'reminder';

export interface Activity {
  id: string;
  type: ActivityType;
  text: string;
  at: string;
  userId: string;
  groupId: string | null;
  expenseId?: string;
  category?: Category;
}

export interface Transfer { from: string; to: string; amount: number }
