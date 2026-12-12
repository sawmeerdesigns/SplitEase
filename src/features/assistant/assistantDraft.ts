import type { Category, Currency, Expense, Group, Share, SplitInput, SplitMode, User } from '@/core/types';
import { ME, type ParsedExpense } from '@/core/parsing/expenseParser';
import { findNameMatches, normalizeName, suggestPeople } from '@/core/people/people';
import { allocate, calculateSplit, convertAmount, strangers } from '@/core/splitting/splitCalculator';
import { fxRate } from '@/core/money/currency';
import type { ExpensePrefill } from '@/features/expenses';

/**
 * Turns a parsed description into a draft expense: names resolved against real people, amounts
 * recomputed by the split calculator (parser/LLM numbers are only suggestions). Pure: nothing here
 * saves anything. Only confirmDraft() writes, and only through the callbacks it is given.
 */
/** `suggestions`: for an unknown name, people whose name sounds like it ("Did you mean…?"). */
export interface NameResolution { name: string; status: 'unique' | 'ambiguous' | 'unknown'; matches: User[]; suggestions: User[] }
/** per typed name: a chosen user id, or 'guest' = create a new guest with that name on confirm */
export type Pick = string | 'guest';
/** friendId: opened from a friend's page; that friend joins a no-group draft that names nobody */
export interface DraftChoices { groupId: string | null; picks: Record<string, Pick>; payerId?: string; participantIds?: string[]; friendId?: string }
export interface DraftContext { me: string; users: User[]; groups: Group[]; defaultCurrency: Currency; now?: Date }

export interface Draft {
  groupId: string | null;
  title: string;
  category: Category;
  date: string;
  amount: number; // minor units in `currency`
  currency: Currency;
  payerId: string;
  participantIds: string[]; // may contain guest placeholders `guest:<name>`
  mode: SplitMode;
  inputs: SplitInput[];
  splits: Share[];
  resolutions: NameResolution[];
  errors: string[];
  warnings: string[];
  /** the text's split method couldn't be used (shown prominently, not as a muted note) */
  fallback: string | null;
}

export const GUEST_PREFIX = 'guest:';
const GROUP_SYNONYMS: Record<string, string[]> = {
  roommates: ['flat', 'room', 'house', 'home', 'apartment', 'hostel'], flatmates: ['flat', 'room', 'house', 'home', 'apartment'],
  housemates: ['house', 'home', 'flat'], colleagues: ['office', 'work', 'team', 'lunch'], team: ['team', 'office', 'work'], family: ['family', 'home'],
};

/** Unique match -> suggest; several -> the user picks; none -> offer a new guest (never an account). */
export function resolveName(name: string, candidates: User[], me: string): NameResolution {
  const others = candidates.filter((u) => u.id !== me);
  const matches = findNameMatches(others, name);
  return { name, status: matches.length === 1 ? 'unique' : matches.length ? 'ambiguous' : 'unknown', matches, suggestions: matches.length ? [] : suggestPeople(others, name) };
}

/** Groups a hint like "roommates" or "Pokhara Trip" could mean. */
export function resolveGroupHint(hint: string | null, groups: Group[]): Group[] {
  if (!hint) return [];
  const h = normalizeName(hint);
  const exact = groups.filter((g) => normalizeName(g.name) === h || normalizeName(g.name).includes(h));
  if (exact.length) return exact;
  const words = GROUP_SYNONYMS[h] ?? [];
  return groups.filter((g) => words.some((w) => normalizeName(g.name).split(/[^a-z0-9]+/).includes(w)));
}

export function buildDraft(parsed: ParsedExpense, ctx: DraftContext, choices: DraftChoices): Draft {
  const { me } = ctx;
  const errors: string[] = [];
  const warnings: string[] = [];
  const group = ctx.groups.find((g) => g.id === choices.groupId) ?? null;
  const candidates = group ? ctx.users.filter((u) => group.memberIds.includes(u.id)) : ctx.users;

  const resolutions = parsed.participants.map((n) => resolveName(n, candidates, me));
  if (parsed.payer && parsed.payer !== ME && !parsed.participants.includes(parsed.payer)) resolutions.push(resolveName(parsed.payer, candidates, me));
  const idFor = (name: string): string | null => {
    if (name === ME) return me;
    const pick = choices.picks[name];
    const r = resolutions.find((x) => x.name === name);
    if (pick === 'guest') return GUEST_PREFIX + name.trim();
    if (pick && pick !== me && candidates.some((u) => u.id === pick)) return pick; // a match, or anyone picked for an unknown name
    return r?.status === 'unique' ? r.matches[0].id : null;
  };
  for (const r of resolutions) {
    if (idFor(r.name)) continue;
    errors.push(r.status === 'ambiguous' ? `Which ${r.name}? Pick one below.` : `${r.name} isn’t ${group ? `in ${group.name}` : 'one of your people'}: add them as a guest or pick someone.`);
  }

  let participantIds: string[];
  if (choices.participantIds) participantIds = [...new Set(choices.participantIds)];
  else {
    const named = parsed.participants.map(idFor).filter((x): x is string => !!x);
    if (!named.length && !group && choices.friendId && choices.friendId !== me && ctx.users.some((u) => u.id === choices.friendId)) named.push(choices.friendId);
    participantIds = named.length || !group ? [...(parsed.includesMe ? [me] : []), ...named] : [...group.memberIds];
    if (!named.length && group && !parsed.includesMe) participantIds = participantIds.filter((id) => id !== me);
    if (parsed.unnamedCount > 0) errors.push(`You mentioned ${parsed.unnamedCount} ${parsed.unnamedCount === 1 ? 'person' : 'people'} without a name: pick them below.`);
  }
  participantIds = [...new Set(participantIds)];

  const payerId = choices.payerId ?? (parsed.payer ? idFor(parsed.payer) : me) ?? me;
  if (!parsed.payer && !choices.payerId) warnings.push('Nobody was named as the payer, so it assumes you paid');

  const currency = parsed.currency ?? group?.currency ?? ctx.defaultCurrency;
  if (!parsed.currency) warnings.push(`No currency in the text: using ${currency}`);
  const amount = parsed.amount ?? 0;
  if (!(Number.isSafeInteger(amount) && amount > 0)) errors.push('How much was it? Add the amount to the text.');

  const people = [...new Set([...participantIds, ...(group ? [] : [payerId])])];
  if (participantIds.length < 2 && !(participantIds.length === 1 && participantIds[0] !== payerId)) errors.push('Who was this split with? Pick at least one other person.');
  if (group) {
    const outside = participantIds.concat(payerId).filter((id) => !id.startsWith(GUEST_PREFIX) && !group.memberIds.includes(id));
    if (outside.length) errors.push(`Not in ${group.name}: ${outside.map((id) => ctx.users.find((u) => u.id === id)?.name ?? id).join(', ')}`);
  }

  // Shares/exact values: parser numbers mapped to people; the calculator does the maths.
  let mode: SplitMode = parsed.splitMethod;
  const valueOf = new Map<string, number>();
  for (const s of parsed.shares) {
    const id = idFor(s.name);
    if (id) valueOf.set(id, s.value);
  }
  // "Rahul paid 900. Sita owes 300 and I owe 600": the stated amounts cover the bill, so the unpriced payer isn't sharing.
  const stated = participantIds.filter((id) => valueOf.has(id));
  if (mode === 'exact' && !choices.participantIds && stated.length && stated.reduce((a, id) => a + valueOf.get(id)!, 0) === amount) participantIds = stated;
  let fallback: string | null = null;
  if (mode !== 'equal' && participantIds.some((id) => !valueOf.has(id))) {
    fallback = `Not everyone has ${mode === 'exact' ? 'an amount' : 'a portion'}, so this draft splits it equally instead. Check it, or use Edit Split.`;
    mode = 'equal';
  }
  const scope = group ? group.memberIds.filter((id) => !participantIds.includes(id)).concat(participantIds) : people;
  const inputs: SplitInput[] = [...new Set([...scope, ...participantIds])].map((id) => ({
    userId: id, value: mode === 'equal' ? 0 : valueOf.get(id) ?? 0, included: participantIds.includes(id),
  })).map((i) => (mode !== 'equal' && !i.included ? { ...i, included: true, value: 0 } : i));
  const split = amount > 0 && participantIds.length ? calculateSplit(amount, mode, inputs) : { splits: [], error: null, remaining: 0 };
  if (split.error) errors.push(mode === 'exact' ? `${split.error} (amounts in the text add up to a different total)` : split.error);

  return {
    groupId: group?.id ?? null, title: parsed.title, category: parsed.category, date: parsed.date, amount, currency, payerId, participantIds,
    mode, inputs, splits: split.splits, resolutions, errors: [...new Set(errors)], warnings, fallback,
  };
}

export interface ConfirmDeps {
  addGuest(name: string): User;
  addGroupMembers(groupId: string, ids: string[]): void;
  saveExpense(e: Expense): void;
  newId(): string;
}

/**
 * The only write path, run on "Confirm & Add Expense". Creates the guests the user chose to add,
 * then saves one expense whose payers and splits add up exactly. Throws (saving nothing) on an invalid draft.
 */
export function confirmDraft(d: Draft, ctx: DraftContext, deps: ConfirmDeps): Expense {
  if (d.errors.length) throw new Error(d.errors[0]);
  const group = ctx.groups.find((g) => g.id === d.groupId) ?? null;
  const baseCurrency = group?.currency ?? d.currency;
  const rate = d.currency === baseCurrency ? 1 : fxRate(d.currency, baseCurrency);
  const baseTotal = convertAmount(d.amount, rate);
  if (baseTotal <= 0) throw new Error('The amount is too small');
  const toBase = (xs: Share[]) => {
    const parts = allocate(baseTotal, xs.map((x) => x.amount));
    return xs.map((x, i) => ({ userId: x.userId, amount: parts[i] })).filter((x) => x.amount > 0);
  };
  // validate everything before the first write
  const people = group ? [...group.memberIds, ...pendingGuests(d)] : [...new Set([d.payerId, ...d.participantIds])];
  if (strangers(people, [{ userId: d.payerId, amount: d.amount }], d.splits).length) throw new Error('Everyone paying or sharing must be in this group or friend list');
  if (d.splits.reduce((a, s) => a + s.amount, 0) !== d.amount) throw new Error('The split does not add up to the total');

  const guestIds = new Map<string, string>();
  for (const id of new Set([...d.participantIds, d.payerId])) if (id.startsWith(GUEST_PREFIX)) guestIds.set(id, deps.addGuest(id.slice(GUEST_PREFIX.length)).id);
  const real = (id: string) => guestIds.get(id) ?? id;
  if (group && guestIds.size) deps.addGroupMembers(group.id, [...guestIds.values()]);

  const day = new Date(`${d.date}T12:00:00`);
  const t = new Date();
  const sameDay = d.date === `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const e: Expense = {
    id: deps.newId(), groupId: d.groupId, description: d.title, category: d.category,
    amount: baseTotal, currency: baseCurrency, originalAmount: d.amount, originalCurrency: d.currency, exchangeRate: rate,
    payers: toBase([{ userId: real(d.payerId), amount: d.amount }]),
    splits: toBase(d.splits.map((s) => ({ ...s, userId: real(s.userId) }))),
    splitMode: d.mode, splitInputs: d.inputs.map((i) => ({ ...i, userId: real(i.userId) })),
    date: sameDay || isNaN(day.getTime()) ? new Date().toISOString() : day.toISOString(),
    notes: '', receiptUri: null, recurring: 'none', comments: [], createdBy: ctx.me,
  };
  deps.saveExpense(e);
  return e;
}

/** New guests the draft would create (only Confirm creates them). */
export const pendingGuests = (d: Draft) => [...new Set([...d.participantIds, d.payerId])].filter((id) => id.startsWith(GUEST_PREFIX));

/**
 * "Edit Split": the draft as an Add Expense prefill. Pure, writes nothing. Returns null while the draft
 * still needs new guests, since creating them here would save something before the user confirms.
 */
export function draftToPrefill(d: Draft, me: string): ExpensePrefill | null {
  if (pendingGuests(d).length) return null;
  const valued = d.mode === 'shares' || d.mode === 'exact';
  return {
    source: 'assistant', description: d.title, category: d.category, amount: d.amount || undefined, currency: d.currency,
    groupId: d.groupId, friendIds: d.groupId ? undefined : [...new Set([...d.participantIds, d.payerId])].filter((id) => id !== me), payerId: d.payerId, mode: d.mode,
    values: valued ? Object.fromEntries(d.inputs.map((i) => [i.userId, i.value])) : undefined,
    // Add Expense ticks anyone it isn't told about, so say whether I'm in it too.
    included: { [me]: d.participantIds.includes(me), ...Object.fromEntries(d.inputs.map((i) => [i.userId, i.included])) }, day: d.date,
  };
}
