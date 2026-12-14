import { useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, type TextInputInstance, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useStore, useMe } from '@/store';
import { allocate, calculateSplit, convertAmount, payersRemaining, strangers } from '@/core/splitting/splitCalculator';
import { calculateItemSplit, editorToItemSplit, itemSplitToEditor, type ItemEditorState } from '@/core/splitting/itemSplit';
import { getPrefill } from '.';
import { ItemSplitEditor, emptyItemRow } from './ItemSplitEditor';
import { CATEGORIES, detectCategory } from '@/core/categories/categories';
import { formatMoney, fxRate, minorToInput, parseMoney, symbolOf } from '@/core/money/currency';
import { uid } from '@/core/ids/id';
import { Text } from '@/shared/components/Text';
import { CategoryTile, Icon } from '@/shared/components/icons';
import { Avatar, Banner, Button, Disclosure, Empty, Field, Footer, Pill, SectionTitle, Toggle, goBack, Input, KeyboardScreen, KeyboardScroll, useSuccess } from '@/shared/components/ui';
import type { Category, Currency, Expense, Recurrence, SplitInput, SplitMode } from '@/core/types';
import { labelFor } from '@/core/people/people';
import { currencyOnScope, isIncluded } from '@/core/splitting/expenseForm';
import { FriendPicker, GroupPicker } from '@/shared/components/RecentPicker';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { DateInput, Dropzone } from '@/shared/components/DesktopViews';
import { toast } from '@/shared/components/Toast';
import { haptics } from '@/infrastructure/haptics';

const MODES: { value: SplitMode; label: string; hint: string }[] = [
  { value: 'items', label: 'By item', hint: 'Assign each item on the bill; tax, service and discount follow' },
  { value: 'equal', label: 'Equally', hint: 'Everyone ticked pays the same' },
  { value: 'exact', label: 'Exact amounts', hint: 'Type what each person owes' },
  { value: 'percent', label: 'Percentages', hint: 'Percentages add up to 100%' },
  { value: 'shares', label: 'Shares', hint: 'For example 2 shares against 1 share' },
  { value: 'adjust', label: 'Adjustments', hint: 'An equal split, plus or minus per person' },
];
/** Local calendar day as YYYY-MM-DD. */
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** exact & adjust inputs are money (minor units); percent & shares are plain numbers. */
const isMoneyMode = (m: SplitMode) => m === 'exact' || m === 'adjust';

export default function AddExpenseScreen() {
  const params = useLocalSearchParams<{ groupId?: string; friendId?: string; expenseId?: string; prefill?: string }>();
  const me = useMe();
  const { groups, users, expenses, defaultCurrency, saveExpense } = useStore();
  const desktop = useDesktop();
  const editing = expenses.find((e) => e.id === params.expenseId && !e.deletedAt); // a deleted expense can't be edited back to life
  // A suggestion from a receipt scan or the assistant: fills the form, saves nothing until "Confirm & add".
  const pf = editing ? null : getPrefill(params.prefill);
  const pfScope = pf && (pf.groupId === undefined || pf.groupId === null || groups.some((g) => g.id === pf.groupId));

  // ----- scope -----
  const [groupId, setGroupId] = useState<string | null>(editing ? editing.groupId : pfScope && pf.groupId !== undefined ? pf.groupId : params.groupId ?? null); // never a guessed group
  const [friendIds, setFriendIds] = useState<string[]>(
    editing && !editing.groupId ? editing.splitInputs.map((s) => s.userId).filter((id) => id !== me)
      : pf?.friendIds ? pf.friendIds.filter((id) => id !== me && users.some((u) => u.id === id)) : params.friendId ? [params.friendId] : [],
  );
  const group = groups.find((g) => g.id === groupId);
  // Editing keeps people already on the expense who have since left the group (the server allows exactly that).
  const people = group ? [...new Set([...group.memberIds, ...(editing ? [...editing.payers, ...editing.splits].map((p) => p.userId) : [])])] : [me, ...friendIds];
  const baseCurrency: Currency = editing?.currency ?? group?.currency ?? defaultCurrency;

  // ----- basics -----
  const [description, setDescription] = useState(editing?.description ?? pf?.description?.slice(0, 200) ?? '');
  const [category, setCategory] = useState<Category>(editing?.category ?? pf?.category ?? (pf?.description ? detectCategory(pf.description) : null) ?? 'general');
  const [categoryLocked, setCategoryLocked] = useState(!!editing || !!pf?.category);
  const [amountText, setAmountText] = useState(editing ? minorToInput(editing.originalAmount) : pf?.amount ? minorToInput(pf.amount) : '');
  const [currency, setCurrency] = useState<Currency>(editing?.originalCurrency ?? pf?.currency ?? baseCurrency);
  // a prefill in another currency (a $ receipt in an NPR group) starts at the usual rate, as picking the currency does
  const [rateText, setRateText] = useState(String(editing?.exchangeRate ?? fxRate(currency, baseCurrency)));

  // ----- payers -----
  const [multiPayer, setMultiPayer] = useState((editing?.payers.length ?? 1) > 1);
  const [payerId, setPayerId] = useState(editing?.payers[0]?.userId ?? pf?.payerId ?? me);
  const [payerText, setPayerText] = useState<Record<string, string>>(() =>
    editing?.payerInputs ? Object.fromEntries(editing.payerInputs.map((p) => [p.userId, minorToInput(p.amount)]))
      : editing ? Object.fromEntries(allocate(editing.originalAmount, editing.payers.map((p) => p.amount)).map((a, i) => [editing.payers[i].userId, minorToInput(a)])) : {},
  );

  // ----- split -----
  // A group bill usually has items and portions, so a new group expense starts on By item; with friends, equally
  const [mode, setModeState] = useState<SplitMode>(editing?.splitMode ?? pf?.mode ?? (groupId ? 'items' : 'equal'));
  const [modeChosen, setModeChosen] = useState(!!editing || !!pf?.mode);
  const setMode = (m: SplitMode) => { setModeChosen(true); setModeState(m); };
  const [included, setIncluded] = useState<Record<string, boolean>>(() =>
    editing ? Object.fromEntries(editing.splitInputs.map((s) => [s.userId, s.included])) : pf?.included ?? {},
  );
  const [valueText, setValueText] = useState<Record<string, string>>(() =>
    editing ? Object.fromEntries(editing.splitInputs.map((s) => [s.userId, isMoneyMode(editing.splitMode) ? minorToInput(s.value) : s.value ? String(s.value) : '']))
      : pf?.values ? Object.fromEntries(Object.entries(pf.values).map(([id, v]) => [id, isMoneyMode(pf.mode ?? 'equal') ? minorToInput(v) : String(v)])) : {},
  );
  const [itemState, setItemState] = useState<ItemEditorState>(() => {
    const s = editing?.itemSplit ?? pf?.itemSplit;
    return s ? itemSplitToEditor(s) : { merchant: '', rows: [emptyItemRow()], taxText: '', serviceText: '', discountText: '', allocation: 'proportional', manualText: {} };
  });

  // ----- extras -----
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [receiptUri, setReceiptUri] = useState<string | null>(editing?.receiptUri ?? pf?.receiptUri ?? null);
  const [recurring, setRecurring] = useState<Recurrence>(editing?.recurring ?? 'none');
  const initialDay = localDay(editing ? new Date(editing.date) : new Date());
  const [dayText, setDayText] = useState(pf?.day && /^\d{4}-\d{2}-\d{2}$/.test(pf.day) ? pf.day : initialDay); // YYYY-MM-DD
  const busy = useRef(false);
  const [done, finish] = useSuccess(); // a double tap must not save twice or land on the next screen
  const [error, setError] = useState('');

  // ----- derived -----
  const itemSplit = mode === 'items' ? editorToItemSplit(itemState, people) : undefined; // hidden assignees from a previous scope drop out
  const itemsTotal = itemSplit ? itemSplit.items.reduce((a, i) => a + i.price, 0) + itemSplit.tax + itemSplit.serviceCharge - itemSplit.discount : 0;
  // By item with no total typed: the bill is what the items add up to (a typed total is checked against them)
  const total = itemSplit && !amountText.trim() ? Math.max(itemsTotal, 0) : parseMoney(amountText); // in `currency`
  const rate = currency === baseCurrency ? 1 : Number(rateText) || 0;
  const baseTotal = convertAmount(total, rate);
  const firstOf = (id: string) => users.find((u) => u.id === id)?.name.trim().split(' ')[0] ?? '?';
  const name = (id: string) => {
    if (id === me) return 'You';
    const u = users.find((x) => x.id === id);
    // Two people here share a first name: show what tells them apart.
    return u && people.some((p) => p !== id && p !== me && firstOf(p).toLowerCase() === firstOf(id).toLowerCase()) ? labelFor(u, users, me) : firstOf(id);
  };

  const inputs: SplitInput[] = people.map((id) => {
    const t = valueText[id] ?? '';
    return { userId: id, value: isMoneyMode(mode) ? parseMoney(t) : Number(t) || 0, included: isIncluded(mode, included[id], !!(editing && group)) };
  });
  const itemResult = itemSplit ? calculateItemSplit(total, itemSplit) : null;
  const split = itemResult ? { splits: itemResult.splits, remaining: 0, error: itemResult.error } : calculateSplit(total, mode, inputs);
  // items mode keeps each person's computed share as their input (re-edit reads the items, not these)
  const splitInputs: SplitInput[] = mode === 'items' ? people.map((id) => ({ userId: id, value: split.splits.find((x) => x.userId === id)?.amount ?? 0, included: split.splits.some((x) => x.userId === id) })) : inputs;
  const payer = people.includes(payerId) ? payerId : me; // scope change drops a payer who isn't in it
  const payersOrig = multiPayer ? people.map((id) => ({ userId: id, amount: parseMoney(payerText[id] ?? '') })).filter((p) => p.amount > 0) : [{ userId: payer, amount: total }];
  const payerLeft = payersRemaining(total, payersOrig);
  const fmt = (v: number) => formatMoney(v, currency);

  const scopeParams = params.groupId ? { groupId: params.groupId } : params.friendId ? { friendId: params.friendId } : {};
  const onDescription = (t: string) => {
    setDescription(t);
    if (!categoryLocked) setCategory(detectCategory(t) ?? 'general');
  };
  const onScope = (id: string | null) => {
    if (editing) return; // moving an expense between groups would orphan its balances
    setGroupId(id);
    if (!modeChosen) setModeState(id ? 'items' : 'equal');
    const next = currencyOnScope(pf?.currency, currency, groups.find((g) => g.id === id)?.currency ?? defaultCurrency);
    setCurrency(next.currency);
    setRateText(next.rate);
  };
  const pickReceipt = async () => {
    // Web hands back a blob: URL that dies on reload, so keep the image itself as a data URL there.
    const web = Platform.OS === 'web';
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, base64: web });
    if (r.canceled) return;
    const a = r.assets[0];
    setReceiptUri(web && a.base64 ? `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}` : a.uri);
  };

  const amountRef = useRef<TextInputInstance>(null);
  // The inline banner sits under a long form: a toast says why nothing happened wherever the person is
  const fail = (m: string) => { setError(m); toast(m, 'error'); };
  const save = () => {
    if (busy.current) return;
    setError('');
    if (!description.trim()) return fail('Add a description');
    if (total <= 0) return fail('Enter an amount');
    if (people.length < 2) return fail('Pick a group or at least one friend');
    if (rate <= 0) return fail('The exchange rate must be more than 0');
    if (baseTotal <= 0) return fail(`The amount is too small to convert into ${baseCurrency}`);
    if (split.error) return fail(split.error);
    if (payerLeft !== 0) return fail(`Payers must add up to ${fmt(total)}`);
    if (strangers(people, payersOrig, split.splits).length) return fail('Everyone paying or sharing must be in this group or friend list');
    const day = new Date(`${dayText}T12:00:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayText) || isNaN(day.getTime())) return fail('Enter the date as YYYY-MM-DD');
    // Keep the original time when the day is unchanged; turning on a repeat starts it today (its anchor day).
    const startsRepeat = recurring !== 'none' && (!editing || editing.recurring === 'none') && dayText === initialDay;
    const date = startsRepeat ? new Date().toISOString() : dayText === initialDay ? editing?.date ?? new Date().toISOString() : day.toISOString();
    // Convert to base currency proportionally so no cent is lost in conversion. A share that rounds to
    // nothing in the base currency is dropped (it would read "paid $0.00").
    const toBase = (xs: { userId: string; amount: number }[]) => {
      const parts = allocate(baseTotal, xs.map((x) => x.amount));
      return xs.map((x, i) => ({ userId: x.userId, amount: parts[i] })).filter((x) => x.amount > 0);
    };
    const e: Expense = {
      id: editing?.id ?? uid(),
      groupId,
      description: description.trim(),
      category,
      amount: baseTotal,
      currency: baseCurrency,
      originalAmount: total,
      originalCurrency: currency,
      exchangeRate: rate,
      payers: toBase(payersOrig),
      splits: toBase(split.splits),
      splitMode: mode,
      splitInputs,
      payerInputs: multiPayer ? payersOrig : undefined,
      itemSplit,
      date,
      notes: notes.trim(),
      receiptUri,
      recurring,
      lastRecurredAt: recurring !== 'none' ? editing?.lastRecurredAt ?? new Date().toISOString() : undefined,
      comments: editing?.comments ?? [],
      createdBy: editing?.createdBy ?? me,
    };
    busy.current = true;
    saveExpense(e, { fromReceipt: pf?.source === 'receipt' });
    toast(editing ? 'Expense updated' : 'Expense added');
    finish(() => goBack());
  };

  if (!groups.length && !users.some((u) => u.id !== me)) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas p-8">
        <Empty icon="people" title="Who are you splitting with?" body="Start a group or add a friend first, then add the expense" action={{ label: 'Start a group', onPress: () => router.replace('/group/new') }} />
      </View>
    );
  }

  const splitBanner = (() => {
    if (total <= 0) return null;
    if (mode === 'exact') return <Banner ok={split.remaining === 0} text={split.remaining === 0 ? 'Amounts add up' : `${fmt(Math.abs(split.remaining))} ${split.remaining > 0 ? 'left to assign' : 'over the total'}`} />;
    if (mode === 'percent') return <Banner ok={split.remaining === 0} text={split.remaining === 0 ? '100% assigned' : `${+Math.abs(split.remaining).toFixed(3)}% ${split.remaining > 0 ? 'left' : 'over'}`} />;
    if (itemResult && itemResult.computedTotal !== total && itemResult.itemsSubtotal > 0) {
      return <Banner ok={false} text={`Items + tax + service − discount = ${fmt(itemResult.computedTotal)}, but the total is ${fmt(total)}`} />;
    }
    if (split.error) return <Banner ok={false} text={split.error} />;
    if (itemResult) return <Banner ok text="Items, tax and discount add up to the total" />;
    return null; // equal/shares/adjust: the per-person amounts already show it worked
  })();

  const modeLabel = MODES.find((m) => m.value === mode)!;
  // Open "More options" straight away when editing an expense that already uses them.
  const usesAdvanced = (!!editing || !!pf) && (mode !== 'equal' || multiPayer || currency !== baseCurrency || !!notes || recurring !== 'none' || !!receiptUri);
  const summary = [
    currency,
    modeLabel.label.toLowerCase(),
    multiPayer ? 'several payers' : null,
    dayText !== initialDay ? dayText : null,
    recurring !== 'none' ? `repeats ${recurring}` : null,
    receiptUri ? 'receipt' : null,
  ].filter(Boolean).join(', ');

  return (
    <KeyboardScreen>
      <Stack.Screen options={{ title: editing ? 'Edit expense' : 'Add expense' }} />
      <KeyboardScroll contentContainerClassName="px-4 pb-16 pt-2">
        {/* 1. What and how much, first and largest: the one thing every expense needs */}
        <View className="mt-2 rounded-xl bg-surface p-4">
        <View className="flex-row items-center">
          <CategoryTile category={category} size={48} />
          <View className="ml-3 flex-1">
            <Input
              value={description}
              onChangeText={onDescription}
              placeholder="Description"
              autoFocus={!editing}
              maxLength={200}
              accessibilityLabel="Description"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => amountRef.current?.focus()}
              className="h-12 rounded-lg border bg-canvas px-3.5 text-[16px] text-ink"
            />
          </View>
        </View>
        <View className="mt-3 h-20 flex-row items-center rounded-lg bg-canvas px-4">
          <Text className="mr-2 text-[26px] text-muted">{symbolOf(currency)}</Text>
          <Input
            ref={amountRef}
            value={amountText}
            onChangeText={setAmountText}
            returnKeyType="done"
            keyboardType="decimal-pad"
            placeholder={itemSplit && itemsTotal > 0 ? minorToInput(itemsTotal) : '0.00'}
            accessibilityLabel={`Amount in ${currency}`}
            className="h-full flex-1 text-[40px] font-semibold text-ink"
          />
        </View>
        <Text className="mt-2 text-[14px] text-muted">
          Filed under {CATEGORIES[category].label}{!categoryLocked && description.length > 2 ? ', guessed from the description' : ''}
          {currency !== baseCurrency && baseTotal > 0 ? `, ${formatMoney(baseTotal, baseCurrency)} in ${baseCurrency}` : ''}
        </Text>
        </View>

        {!editing && !pf && (
          <View className="mt-3 flex-row gap-2">
            <View className="flex-1"><Button variant="secondary" icon="scan" title="Scan a receipt" onPress={() => router.replace({ pathname: '/expense/scan', params: scopeParams })} /></View>
            <View className="flex-1"><Button variant="secondary" icon="chatbubble-ellipses" title="Describe it" onPress={() => router.replace({ pathname: '/expense/assistant', params: scopeParams })} /></View>
          </View>
        )}

        {/* 2. Who it's with */}
        <SectionTitle>Who it’s with</SectionTitle>
        {/* A group, or friends without a group: picking one clears the other. Nothing is preselected. */}
        {(!editing || groupId) && (
          <>
                        <GroupPicker selected={groupId} onPick={onScope} />
          </>
        )}
        {!editing || !groupId ? (
          <>
            <Text className="mb-1.5 mt-4 text-[14px] text-muted">{groupId ? 'Or pick people instead' : 'Or pick people'}</Text>
            <FriendPicker selected={groupId ? [] : friendIds} onToggle={(id) => {
              if (groupId) onScope(null);
              setFriendIds((f) => (groupId ? [id] : f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
            }} />
          </>
        ) : null}

        {/* 3. Who paid */}
        <SectionTitle>Paid by</SectionTitle>
        {!multiPayer ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {people.map((id) => <Pill key={id} label={name(id)} active={payer === id} onPress={() => setPayerId(id)} />)}
          </ScrollView>
        ) : (
          <View className="gap-2">
            {people.map((id) => (
              <PersonRow key={id} id={id} name={name(id)}>
                <MoneyInput label={`${name(id)} paid`} value={payerText[id] ?? ''} onChange={(t) => setPayerText({ ...payerText, [id]: t })} />
              </PersonRow>
            ))}
            {total > 0 && <Banner ok={payerLeft === 0} text={payerLeft === 0 ? 'Payers add up' : `${fmt(Math.abs(payerLeft))} ${payerLeft > 0 ? 'left to assign' : 'over the total'}`} />}
          </View>
        )}

        {/* 4. Split between */}
        <SectionTitle>{mode === 'equal' ? 'Split equally between' : mode === 'items' ? 'Split by item' : `Split by ${modeLabel.label.toLowerCase()}`}</SectionTitle>
        {mode === 'items' ? (
          <View>
            <ItemSplitEditor state={itemState} onChange={setItemState} currency={currency} people={people} name={name}
              onAddPerson={(id) => {
                if (people.includes(id)) return;
                // A group expense only has members: the person joins the group (they can be removed there)
                if (group) { useStore.getState().addMembers(group.id, [id]); toast(`${name(id)} added to ${group.name}`); }
                else setFriendIds((f) => [...f, id]);
              }} />
            {itemResult && itemResult.computedTotal > 0 && itemResult.computedTotal !== total && (
              <View className="mt-2"><Button small variant="secondary" title={`Use the items total, ${fmt(itemResult.computedTotal)}`} onPress={() => setAmountText(minorToInput(itemResult.computedTotal))} /></View>
            )}
            {!split.error && split.splits.length > 0 && (
              <View className="mt-3 gap-2">
                <Text className="text-[14px] font-medium text-muted">Draft: what each person owes</Text>
                {itemResult!.breakdown.map((b) => (
                  <PersonRow key={b.userId} id={b.userId} name={name(b.userId)}
                    sub={`items ${fmt(b.items)}${b.tax + b.service ? `, tax/service ${fmt(b.tax + b.service)}` : ''}${b.discount ? `, discount −${fmt(b.discount)}` : ''}${b.manual ? `, extras ${fmt(b.manual)}` : ''}`}>
                    <Text className="text-[15px] font-semibold text-ink">{fmt(b.total)}</Text>
                  </PersonRow>
                ))}
              </View>
            )}
          </View>
        ) : (
        <View className="gap-2">
          {people.map((id) => {
            const inc = included[id] ?? true;
            const share = split.splits.find((x) => x.userId === id)?.amount ?? 0;
            const toggle = () => setIncluded({ ...included, [id]: !inc });
            return (
              <PersonRow key={id} id={id} name={name(id)} sub={total > 0 && share ? fmt(share) : undefined} onPress={mode === 'equal' || mode === 'adjust' ? toggle : undefined} dim={(mode === 'equal' || mode === 'adjust') && !inc}>
                {mode === 'equal' && <Icon name={inc ? 'checkmark-circle' : 'ellipse'} filled={inc} size={22} color={inc ? '#447acb' : '#aaa195'} />}
                {mode === 'exact' && <MoneyInput label={`${name(id)} owes`} value={valueText[id] ?? ''} onChange={(t) => setValueText({ ...valueText, [id]: t })} />}
                {mode === 'percent' && <MoneyInput label={`${name(id)} percentage`} value={valueText[id] ?? ''} onChange={(t) => setValueText({ ...valueText, [id]: t })} suffix="%" />}
                {mode === 'shares' && <MoneyInput label={`${name(id)} shares`} value={valueText[id] ?? ''} onChange={(t) => setValueText({ ...valueText, [id]: t.replace(/[^0-9.]/g, '') })} suffix="sh" numeric />}
                {mode === 'adjust' && inc && <MoneyInput label={`${name(id)} adjustment`} value={valueText[id] ?? ''} onChange={(t) => setValueText({ ...valueText, [id]: t })} prefix="±" signed />}
              </PersonRow>
            );
          })}
        </View>
        )}
        {splitBanner}

        {/* Everything else, folded away until needed */}
        <Disclosure title="More options" summary={summary} initiallyOpen={usesAdvanced}>
          <SectionTitle>Category</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {(Object.keys(CATEGORIES) as Category[]).map((c) => (
              <Pill key={c} icon={CATEGORIES[c].icon} label={CATEGORIES[c].label} active={category === c} onPress={() => { setCategory(c); setCategoryLocked(true); }} />
            ))}
          </ScrollView>

          {/* NPR only for now: no currency picker. A converted prefill (receipt in another currency) still shows its rate. */}
          {currency !== baseCurrency && (
            <View className="mt-3 flex-row items-center rounded-lg bg-surface-2 px-3 py-2">
              <Text className="text-sm text-muted">1 {currency} =</Text>
              <Input value={rateText} onChangeText={setRateText} keyboardType="decimal-pad" className="mx-2 h-11 w-28 rounded-lg border bg-surface px-2 text-right text-ink" accessibilityLabel="Exchange rate" />
              <Text className="text-sm text-muted">{baseCurrency}</Text>
            </View>
          )}

          <SectionTitle>Split method</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {MODES.map((m) => <Pill key={m.value} label={m.label} active={mode === m.value} onPress={() => setMode(m.value)} />)}
          </ScrollView>
          <Text className="mt-1.5 text-[14px] text-muted">{modeLabel.hint}</Text>

          <View className="mt-6 flex-row items-center justify-between">
            <View>
              <Text className="text-[15px] text-ink">Multiple payers</Text>
              <Text className="mt-0.5 text-[14px] text-muted">When more than one person paid</Text>
            </View>
            <Toggle value={multiPayer} onValueChange={setMultiPayer} accessibilityLabel="Multiple payers" />
          </View>

          <SectionTitle>Date</SectionTitle>
          {desktop ? <DateInput value={dayText} onChange={setDayText} label="Date" /> : <Field value={dayText} onChangeText={setDayText} placeholder="YYYY-MM-DD" maxLength={10} keyboardType="numbers-and-punctuation" accessibilityLabel="Date (YYYY-MM-DD)" />}

          <SectionTitle>Repeat</SectionTitle>
          <View className="flex-row">
            {(['none', 'weekly', 'monthly'] as Recurrence[]).map((r) => <Pill key={r} label={r === 'none' ? 'Never' : r[0].toUpperCase() + r.slice(1)} active={recurring === r} onPress={() => setRecurring(r)} />)}
          </View>

          <SectionTitle>Notes and receipt</SectionTitle>
          <Field value={notes} onChangeText={setNotes} placeholder="Add a note" multiline accessibilityLabel="Notes" />
          {desktop ? (
            <Dropzone label={receiptUri ? 'Receipt attached' : 'Attach a receipt photo'} image={receiptUri} onPick={setReceiptUri} onRemove={receiptUri ? () => setReceiptUri(null) : undefined} />
          ) : (
          <Pressable onPress={() => { haptics.tap(); void pickReceipt(); }} accessibilityRole="button" className="h-14 flex-row items-center rounded-xl bg-surface px-3 active:bg-surface-2">
            {receiptUri ? <Image source={{ uri: receiptUri }} className="h-10 w-10 rounded-md" accessibilityLabel="The attached receipt photo" /> : <View className="h-10 w-10 items-center justify-center"><Icon name="camera" size={20} /></View>}
            <Text className="ml-3 flex-1 text-sm text-ink">{receiptUri ? 'Receipt attached' : 'Attach a receipt photo'}</Text>
            {receiptUri && <Pressable onPress={() => { haptics.tap(); setReceiptUri(null); }} hitSlop={12} accessibilityRole="button" className="active:opacity-60"><Text className="text-sm font-medium text-owe">Remove</Text></Pressable>}
          </Pressable>
          )}
        </Disclosure>

        <View className="mt-6">
          {!!error && <Banner ok={false} text={error} />}
          {pf && <Text className="text-[14px] text-muted">{pf.source === 'receipt' ? 'Filled in from your receipt scan.' : 'Filled in by the assistant.'} Nothing is saved until you confirm.</Text>}
        </View>
      </KeyboardScroll>
      <Footer><Button title={editing ? 'Save changes' : pf ? 'Confirm & add expense' : 'Add expense'} onPress={save} done={done} /></Footer>
    </KeyboardScreen>
  );
}

function PersonRow({ id, name, sub, children, onPress, dim }: { id: string; name: string; sub?: string; children?: React.ReactNode; onPress?: () => void; dim?: boolean }) {
  const user = useStore((s) => s.users.find((u) => u.id === id));
  const cls = `min-h-14 flex-row items-center rounded-xl bg-surface px-3 py-2 ${dim ? 'opacity-50' : ''}`;
  const body = (
    <>
      <Avatar user={user} size={32} />
      <View className="ml-3 flex-1">
        <Text className="text-[15px] text-ink">{name}</Text>
        {sub && <Text className="mt-0.5 text-[14px] text-muted">{sub}</Text>}
      </View>
      {children}
    </>
  );
  // A disabled Pressable disables nested inputs on web, so only wrap tappable rows.
  return onPress ? <Pressable onPress={() => { haptics.select(); onPress(); }} accessibilityRole="checkbox" accessibilityState={{ checked: !dim }} className={`${cls} active:bg-surface-2`}>{body}</Pressable> : <View className={cls}>{body}</View>;
}

function MoneyInput({ label, value, onChange, prefix, suffix, signed, numeric }: { label: string; value: string; onChange: (t: string) => void; prefix?: string; suffix?: string; signed?: boolean; numeric?: boolean }) {
  return (
    <View className="flex-row items-center">
      {prefix && <Text className="mr-1 text-muted">{prefix}</Text>}
      <Input
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : signed ? 'numbers-and-punctuation' : 'decimal-pad'}
        placeholder="0"
        accessibilityLabel={label}
        className="h-11 w-24 rounded-lg border bg-surface-2 px-2 text-right text-[16px] text-ink"
      />
      {suffix && <Text className="ml-1 w-5 text-[14px] text-muted">{suffix}</Text>}
    </View>
  );
}
