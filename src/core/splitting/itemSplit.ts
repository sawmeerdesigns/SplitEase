import type { ItemSplit, Share } from '../types/index.ts';
import { allocate } from './splitCalculator.ts';
import { minorToInput, parseMoney } from '../money/currency.ts';

export interface PersonBreakdown { userId: string; items: number; tax: number; service: number; discount: number; manual: number; total: number }

export interface ItemSplitResult {
  splits: Share[];
  breakdown: PersonBreakdown[];
  itemsSubtotal: number;
  /** items + tax + service − discount */
  computedTotal: number;
  error: string | null;
}

const isMinor = (n: number) => Number.isInteger(n) && n >= 0;

/**
 * Item-based split. Each item's price is divided over its assignees by weight (largest remainder,
 * so an item never gains or loses a cent); tax, service charge and discount are each allocated in
 * proportion to people's item subtotals (or taken as typed in manual mode). The result sums to
 * exactly `total`, or comes back with an error (never a silently "fixed" total).
 */
export function calculateItemSplit(total: number, s: ItemSplit): ItemSplitResult {
  const fail = (error: string, extra: Partial<ItemSplitResult> = {}): ItemSplitResult =>
    ({ splits: [], breakdown: [], itemsSubtotal: 0, computedTotal: 0, ...extra, error });
  if (!s.items.length) return fail('Add at least one item');
  for (const v of [s.tax, s.serviceCharge, s.discount]) if (!isMinor(v)) return fail('Tax, service and discount must be 0 or more');
  const per = new Map<string, PersonBreakdown>();
  const row = (userId: string) => {
    if (!per.has(userId)) per.set(userId, { userId, items: 0, tax: 0, service: 0, discount: 0, manual: 0, total: 0 });
    return per.get(userId)!;
  };
  let itemsSubtotal = 0;
  for (const it of s.items) {
    const label = it.name.trim() || 'An item';
    if (!isMinor(it.price)) return fail(`${label}: price must be 0 or more`);
    if (!(it.quantity > 0)) return fail(`${label}: quantity must be more than 0`);
    const who = it.assignees.filter((a) => a.weight !== 0);
    if (who.some((a) => !Number.isInteger(a.weight) || a.weight < 0)) return fail(`${label}: portions must be whole numbers`);
    if (new Set(who.map((a) => a.userId)).size !== who.length) return fail(`${label}: someone is listed twice`);
    if (it.price > 0 && !who.length) return fail(`${label}: assign it to someone`);
    itemsSubtotal += it.price;
    allocate(it.price, who.map((a) => a.weight)).forEach((amt, i) => (row(who[i].userId).items += amt));
  }
  const computedTotal = itemsSubtotal + s.tax + s.serviceCharge - s.discount;
  const base = { itemsSubtotal, computedTotal };
  if (s.discount > itemsSubtotal + s.tax + s.serviceCharge) return fail('The discount is larger than the bill', base);
  if (computedTotal !== total) return fail('Items, tax, service and discount don’t add up to the total', base);
  if (total <= 0) return fail('Enter an amount greater than 0', base);

  const people = [...per.values()];
  if (s.allocation === 'manual') {
    const ids = new Set(people.map((p) => p.userId));
    for (const m of s.manualExtras) {
      if (!Number.isInteger(m.amount)) return fail('Manual extras must be whole minor units', base);
      if (m.amount !== 0 && !ids.has(m.userId)) return fail('Manual extras can only go to people who had an item', base);
    }
    const want = s.tax + s.serviceCharge - s.discount;
    const got = s.manualExtras.reduce((a, m) => a + m.amount, 0);
    if (got !== want) return fail('Manual tax/service/discount must add up to the bill’s extras', base);
    for (const m of s.manualExtras) if (ids.has(m.userId)) row(m.userId).manual += m.amount;
  } else {
    const weights = people.map((p) => p.items);
    if (weights.every((w) => w === 0) && s.tax + s.serviceCharge + s.discount > 0) return fail('Extras need at least one priced item', base);
    const tax = allocate(s.tax, weights), svc = allocate(s.serviceCharge, weights), disc = allocate(s.discount, weights);
    people.forEach((p, i) => Object.assign(p, { tax: tax[i], service: svc[i], discount: disc[i] }));
  }
  for (const p of people) p.total = p.items + p.tax + p.service - p.discount + p.manual;
  if (people.some((p) => p.total < 0)) return fail('Someone’s share would be negative', base);
  return { splits: people.filter((p) => p.total !== 0).map((p) => ({ userId: p.userId, amount: p.total })), breakdown: people, ...base, error: null };
}

/** Everyone the split touches (item assignees), in first-seen order. */
export const itemParticipants = (s: ItemSplit) => [...new Set(s.items.flatMap((i) => i.assignees.filter((a) => a.weight > 0).map((a) => a.userId)))];

// ---------- editor state (text fields) <-> ItemSplit ----------

export interface ItemRow { id: string; name: string; qtyText: string; priceText: string; weights: Record<string, number> }
export interface ItemEditorState {
  merchant: string;
  rows: ItemRow[];
  taxText: string;
  serviceText: string;
  discountText: string;
  allocation: ItemSplit['allocation'];
  manualText: Record<string, string>;
}

/** "2" / "1.5" -> number with at most 3 decimals; anything else -> 0 (invalid, caught by the calculator). */
export const parseQty = (t: string) => (/^\d{1,4}(\.\d{1,3})?$/.test(t.trim()) ? Number(t.trim()) : 0);

/** `people`: who can share right now; assignments left over from another group or friend list are dropped. */
export function editorToItemSplit(st: ItemEditorState, people?: string[]): ItemSplit {
  const keep = (id: string) => !people || people.includes(id);
  return {
    merchant: st.merchant.trim() || undefined,
    items: st.rows.map((r) => ({
      id: r.id, name: r.name.trim(), quantity: parseQty(r.qtyText || '1'), price: parseMoney(r.priceText),
      assignees: Object.entries(r.weights).filter(([id, w]) => w > 0 && keep(id)).map(([userId, weight]) => ({ userId, weight })),
    })),
    tax: parseMoney(st.taxText), serviceCharge: parseMoney(st.serviceText), discount: Math.abs(parseMoney(st.discountText)),
    allocation: st.allocation,
    manualExtras: st.allocation === 'manual' ? Object.entries(st.manualText).filter(([id]) => keep(id)).map(([userId, t]) => ({ userId, amount: parseMoney(t) })).filter((m) => m.amount !== 0) : [],
  };
}

export function itemSplitToEditor(s: ItemSplit): ItemEditorState {
  return {
    merchant: s.merchant ?? '',
    rows: s.items.map((i) => ({ id: i.id, name: i.name, qtyText: String(i.quantity), priceText: minorToInput(i.price), weights: Object.fromEntries(i.assignees.map((a) => [a.userId, a.weight])) })),
    taxText: minorToInput(s.tax), serviceText: minorToInput(s.serviceCharge), discountText: minorToInput(s.discount),
    allocation: s.allocation, manualText: Object.fromEntries(s.manualExtras.map((m) => [m.userId, minorToInput(m.amount)])),
  };
}
