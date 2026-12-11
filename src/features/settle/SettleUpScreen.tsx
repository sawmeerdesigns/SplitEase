import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useStore, useMe } from '@/store';
import { friendBalances, groupTransfers } from '@/core/balances/balances';
import { formatMoney, minorToInput, parseMoney } from '@/core/money/currency';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { Avatar, Banner, Button, Empty, Field, Pill, SectionTitle, goBack, notify } from '@/shared/components/ui';
import { initialStatus, statusOf } from '@/core/settlements/settlements';
import type { Currency, PaymentMethod } from '@/core/types';

interface Candidate { key: string; from: string; to: string; amount: number; currency: Currency; groupId: string | null }
const METHODS: { m: PaymentMethod; icon: string }[] = [{ m: 'Cash', icon: 'cash' }, { m: 'Bank Transfer', icon: 'business' }, { m: 'Digital Wallet', icon: 'phone-portrait' }];

export default function SettleUpScreen() {
  const params = useLocalSearchParams<{ groupId?: string; friendId?: string; from?: string; to?: string }>();
  const me = useMe();
  const { groups, users, expenses, settlements, defaultCurrency, addSettlement } = useStore();
  const data = { expenses, settlements };

  // Every debt the user could record here, already simplified per group.
  let candidates: Candidate[] = [];
  const group = groups.find((g) => g.id === params.groupId);
  if (group) {
    // Keyed by who/whom/where, not position: the list re-sorts and shrinks as payments are recorded.
    candidates = groupTransfers(data, group).map((t) => ({ key: `${t.from}-${t.to}-${group.id}-${group.currency}`, ...t, currency: group.currency, groupId: group.id }));
    candidates.sort((a, b) => Number(b.from === me || b.to === me) - Number(a.from === me || a.to === me));
  } else {
    const fb = friendBalances(data, groups, me, defaultCurrency);
    const friends = params.friendId ? [params.friendId] : Object.keys(fb);
    candidates = friends.flatMap((f) =>
      (fb[f]?.lines ?? []).map((l) => ({
        key: `${f}-${l.groupId}-${l.currency}`, from: l.amount > 0 ? f : me, to: l.amount > 0 ? me : f, amount: Math.abs(l.amount), currency: l.currency, groupId: l.groupId,
      })),
    );
  }

  const initial = candidates.find((c) => c.from === params.from && c.to === params.to) ?? candidates.find((c) => c.from === me || c.to === me) ?? candidates[0];
  // Several payments can be settled at once (each in full); a single one can be partial.
  const [picked, setPicked] = useState<string[]>(initial ? [initial.key] : []);
  const chosen = candidates.filter((c) => picked.includes(c.key));
  const sel = chosen.length === 1 ? chosen[0] : undefined;
  const [amountText, setAmountText] = useState(initial ? minorToInput(initial.amount) : '');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [note, setNote] = useState('');
  const busy = useRef(false); // a double tap must not record twice or land on the next screen

  const user = (id: string) => users.find((u) => u.id === id);
  const nm = (id: string) => (id === me ? 'You' : user(id)?.name.split(' ')[0] ?? '?');
  const amount = parseMoney(amountText);

  if (!candidates.length) return <Empty icon="checkmark-circle" title="Nothing to settle" body="When someone owes money here, the payments to make will show up on this screen" action={{ label: 'Done', onPress: () => goBack(group ? `/group/${group.id}` : '/') }} />;

  const choose = (c: Candidate) => {
    const next = picked.includes(c.key) ? picked.filter((k) => k !== c.key) : [...picked, c.key];
    setPicked(next);
    const only = candidates.find((x) => next.length === 1 && x.key === next[0]);
    if (only) setAmountText(minorToInput(only.amount));
  };
  const isGuest = (id: string) => !!user(id)?.guest;
  // Already reported but not yet confirmed: shown so nobody pays twice.
  const pendingFor = (c: Candidate) =>
    settlements.filter((x) => statusOf(x) === 'pending' && x.fromId === c.from && x.toId === c.to && x.groupId === c.groupId && x.currency === c.currency).reduce((a, x) => a + x.amount, 0);
  const willBe = sel ? initialStatus(me, sel.to, isGuest(sel.to)) : 'pending';
  const saveMany = () => {
    if (chosen.length < 2 || busy.current) return;
    busy.current = true;
    for (const c of chosen) addSettlement({ groupId: c.groupId, fromId: c.from, toId: c.to, amount: c.amount, currency: c.currency, method, note });
    const asked = chosen.filter((c) => initialStatus(me, c.to, isGuest(c.to)) === 'pending').length;
    if (asked) notify('Marked as paid', `${asked} of ${chosen.length} payments need the recipient to confirm. Balances update once they do.`);
    goBack(group ? `/group/${group.id}` : '/');
  };
  const manyTotal = chosen.reduce((a, c) => a + c.amount, 0);
  const save = () => {
    if (!sel || amount <= 0 || busy.current) return;
    busy.current = true;
    addSettlement({ groupId: sel.groupId, fromId: sel.from, toId: sel.to, amount, currency: sel.currency, method, note });
    if (willBe === 'pending') notify('Marked as paid', `${nm(sel.to)} will be asked to confirm. Balances update once they do.`);
    goBack(group ? `/group/${group.id}` : '/');
  };
  const cta = !sel ? '' : sel.to === me ? `Record ${formatMoney(amount, sel.currency)} received`
    : sel.from === me ? `I’ve paid ${formatMoney(amount, sel.currency)}` : `Mark ${formatMoney(amount, sel.currency)} as paid`;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="p-4 pb-16" keyboardShouldPersistTaps="handled">
        <SectionTitle>{candidates.length > 1 ? 'Choose one or more payments' : 'Payment'}</SectionTitle>
        {candidates.map((c) => (
          <Pressable
            key={c.key}
            onPress={() => choose(c)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked.includes(c.key) }}
            className={`mb-2 min-h-16 flex-row items-center rounded-2xl border p-3 ${picked.includes(c.key) ? 'border-brand bg-surface-2' : 'border-line bg-surface'}`}
          >
            <View className="mr-2"><Icon name={picked.includes(c.key) ? 'checkmark-circle' : 'ellipse'} filled={picked.includes(c.key)} size={24} color={picked.includes(c.key) ? '#447acb' : '#444444'} /></View>
            <Avatar user={user(c.from)} size={32} />
            <View className="mx-1"><Icon name="arrow-forward" size={14} /></View>
            <Avatar user={user(c.to)} size={32} />
            <View className="ml-3 flex-1">
              <Text className="text-sm text-ink"><Text className="font-medium">{nm(c.from)}</Text> {c.from === me ? 'pay' : 'pays'} <Text className="font-medium">{c.to === me ? 'you' : nm(c.to)}</Text></Text>
              <Text className="mt-0.5 text-xs text-muted">{c.groupId ? groups.find((g) => g.id === c.groupId)?.name : 'Non-group'}</Text>
              {pendingFor(c) > 0 && <Text className="mt-0.5 text-xs text-brand">{formatMoney(pendingFor(c), c.currency)} reported, waiting for confirmation</Text>}
            </View>
            <Text className="text-sm font-semibold text-ink">{formatMoney(c.amount, c.currency)}</Text>
          </Pressable>
        ))}

        {chosen.length > 1 && (
          <>
            <View className="my-6 items-center">
              <Text className="text-[13px] text-muted">{chosen.length} payments, each in full</Text>
              <Text className="mt-1 text-[28px] font-semibold tracking-tight text-ink">{formatMoney(manyTotal, chosen[0].currency)}</Text>
            </View>
            <SectionTitle>Payment method</SectionTitle>
            <View className="mb-4 flex-row flex-wrap">
              {METHODS.map(({ m, icon }) => <Pill key={m} icon={icon} label={m} active={method === m} onPress={() => setMethod(m)} />)}
            </View>
            <Field label="Note or reference (optional)" value={note} onChangeText={setNote} placeholder="e.g. eSewa ref 88213" maxLength={500} />
            <Text className="mb-4 text-xs text-muted">Payments to people on SplitEase count once they confirm; the rest count straight away.</Text>
            <Button title={`Record ${chosen.length} payments`} onPress={saveMany} />
          </>
        )}

        {sel && (
          <>
            <View className="my-6 items-center">
              <View className="flex-row items-center">
                <Avatar user={user(sel.from)} size={56} />
                <View className="mx-4"><Icon name="arrow-forward" size={22} /></View>
                <Avatar user={user(sel.to)} size={56} />
              </View>
              <Text className="mt-3 text-[15px] text-ink"><Text className="font-medium">{nm(sel.from)}</Text> paid <Text className="font-medium">{sel.to === me ? 'you' : nm(sel.to)}</Text></Text>
            </View>
            <Field label={`Amount (${sel.currency})`} accessibilityLabel={`Amount in ${sel.currency}`} value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" />
            {amount > sel.amount && <Banner ok={false} text={`${formatMoney(amount - sel.amount, sel.currency)} more than owed, so the balance flips the other way`} />}
            {amount > 0 && amount < sel.amount && <Banner ok text={`Partial payment, ${formatMoney(sel.amount - amount, sel.currency)} stays owed`} />}
            {sel.to !== me && (
              <View className="mb-3">
                <Button small variant="ghost" icon="qr-code" title={`View ${nm(sel.to)}'s payment QR`} onPress={() => router.push({ pathname: '/payment-qr', params: { userId: sel.to } })} />
              </View>
            )}
            <SectionTitle>Payment method</SectionTitle>
            <View className="mb-4 flex-row flex-wrap">
              {METHODS.map(({ m, icon }) => <Pill key={m} icon={icon} label={m} active={method === m} onPress={() => setMethod(m)} />)}
            </View>
            <Field label="Note or reference (optional)" value={note} onChangeText={setNote} placeholder="e.g. eSewa ref 88213" maxLength={500} />
            <Text className="mb-4 text-xs text-muted">
              {willBe === 'pending'
                ? `${nm(sel.to)} confirms this before it counts towards balances.`
                : sel.to === me ? 'You’re the recipient, so this counts straight away.' : `${nm(sel.to)} isn’t on SplitEase, so this counts straight away.`}
            </Text>
            <Button title={cta} onPress={save} disabled={amount <= 0} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
