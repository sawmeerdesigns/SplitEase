// All money values are integer minor units (paisa / cents). Never floats.
export type Currency = 'NPR' | 'INR' | 'USD' | 'EUR' | 'GBP';
export type Category =
  | 'food' | 'transport' | 'utilities' | 'rent' | 'groceries'
  | 'entertainment' | 'shopping' | 'travel' | 'health' | 'general';
export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'adjust' | 'items';
export type Recurrence = 'none' | 'weekly' | 'monthly';
export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Digital Wallet';

/** Present only on guests: people without an account. Their id is a permanent uuid (guest_profiles.id). */
export interface GuestInfo { createdBy: string; note: string }

/** A registered person or a guest. Guests share the id space, so balances/splits treat both alike. */
export interface User {
  id: string; name: string; email: string; color: string; guest?: GuestInfo;
  /** profile picture: a local uri (demo / just picked) or a short-lived signed URL from the private avatars bucket */
  avatar?: string;
}

export interface Group {
  id: string;
  name: string;
  emoji: string;
  color: string;
  memberIds: string[];
  /** Cloud: members added on this device and not yet pulled back. Only these are pushed (never the whole list). */
  pendingMemberIds?: string[];
  currency: Currency;
  simplifyDebts: boolean;
  createdAt: string;
  /** only the creator can remove other members (cloud rule); missing on rows saved before it was tracked */
  createdBy?: string;
  /** a local uri (demo / picked here, not uploaded yet) or a short-lived signed URL from the private group-photos bucket; null = removed here, not synced yet */
  photo?: string | null;
}

export interface Share { userId: string; amount: number }

/** Raw per-person input for a split mode, kept so the expense can be re-edited. */
export interface SplitInput { userId: string; value: number; included: boolean }

/** One bill line. price = line total in minor units (qty × unit, as printed); quantity is informational. */
export interface BillItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
  /** who had it; weight = portions (1 each = shared equally). */
  assignees: { userId: string; weight: number }[];
}

/** Item-based split (splitMode 'items'), amounts in the expense's original currency. */
export interface ItemSplit {
  merchant?: string;
  items: BillItem[];
  tax: number;
  serviceCharge: number;
  discount: number;
  /** proportional: extras follow each person's item subtotal. manual: manualExtras (net, signed) per person. */
  allocation: 'proportional' | 'manual';
  manualExtras: Share[];
}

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
  /** Present when splitMode is 'items'. */
  itemSplit?: ItemSplit;
  date: string;
  notes: string;
  receiptUri: string | null;
  recurring: Recurrence;
  lastRecurredAt?: string;
  comments: Comment[];
  createdBy: string;
  deletedAt?: string; // soft delete so the audit log and sync keep a tombstone
}

/** pending until the recipient confirms. Only confirmed settlements count towards balances. */
export type SettlementStatus = 'pending' | 'confirmed' | 'rejected';

export interface Settlement {
  id: string;
  groupId: string | null;
  fromId: string; // payer (debtor): profile or guest id
  toId: string; // receiver (creditor): profile or guest id
  amount: number;
  currency: Currency;
  method: PaymentMethod;
  date: string;
  /** Missing on rows saved before confirmation existed: those were final, i.e. confirmed. */
  status?: SettlementStatus;
  note?: string;
  createdBy?: string;
  confirmedAt?: string;
  rejectedAt?: string;
}

export interface AppNotification {
  id: string;
  /** settlement_reported | settlement_confirmed | settlement_rejected | expense_created | expense_updated | expense_deleted | member_added | member_removed */
  type: string;
  title: string;
  message: string;
  at: string;
  readAt?: string;
  settlementId?: string;
  groupId?: string | null;
  expenseId?: string;
  demo?: boolean;
}

/** Which kinds of notifications to receive. Stored on the profile in cloud mode; muted kinds are never created. */
export interface NotificationPrefs { expenses: boolean; groups: boolean; payments: boolean }

/** QR / account details someone shows so others can pay them. Never a payment gateway. */
export interface PaymentProfile {
  userId: string;
  providerName: string; // eSewa, Khalti, bank name…
  accountDisplayName: string;
  /** local file/data URI, or "storage:<path>" in the private payment-qr bucket; null = no QR uploaded */
  qrUri: string | null;
  demo?: boolean;
}

export type ActivityType =
  | 'expense_created' | 'expense_updated' | 'expense_deleted'
  | 'comment_added' | 'settlement' | 'group_created' | 'group_updated' | 'reminder'
  | 'member_added' | 'member_removed';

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
