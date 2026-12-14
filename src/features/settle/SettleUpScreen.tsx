import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useStore, useMe } from '@/store';
import { friendBalances, groupTransfers } from '@/core/balances/balances';
import { formatMoney, minorToInput, parseMoney } from '@/core/money/currency';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { Avatar, Banner, Button, Card, Empty, Field, Footer, SectionTitle, goBack, KeyboardScreen, KeyboardScroll, useSuccess } from '@/shared/components/ui';
import { initialStatus, statusOf } from '@/core/settlements/settlements';
import type { Currency } from '@/core/types';
import { toast } from '@/shared/components/Toast';
import { haptics } from '@/infrastructure/haptics';

interface Candidate { key: string; from: string; to: string; amount: number; currency: Currency; groupId: string | null }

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
  const busy = useRef(false);
  const [done, finish] = useSuccess(); // a double tap must not record twice or land on the next screen

  const user = (id: string) => users.find((u) => u.id === id);
  const nm = (id: string) => (id === me ? 'You' : user(id)?.name.split(' ')[0] ?? '?');
  const amount = parseMoney(amountText);

  if (!candidates.length) return <Empty icon="checkmark-circle" title="You’re all square" body="Nobody owes anything here. Nice." action={{ label: 'Done', onPress: () => goBack(group ? `/group/${group.id}` : '/') }} />;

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
  // Method and note are no longer asked for: every payment is recorded as Cash with no note.
  const settle = (c: Candidate, amount = c.amount) =>
    addSettlement({ groupId: c.groupId, fromId: c.from, toId: c.to, amount, currency: c.currency, method: 'Cash', note: '' });
  const saveMany = () => {
    if (chosen.length < 2 || busy.current) return;
    busy.current = true;
    chosen.forEach((c) => settle(c));
    const asked = chosen.filter((c) => initialStatus(me, c.to, isGuest(c.to)) === 'pending').length;
    toast(`${chosen.length} payments recorded`, 'success', asked ? `${asked} need the recipient to confirm before balances update` : '');
    finish(() => goBack(group ? `/group/${group.id}` : '/'));
  };
  const manyTotals = [...chosen.reduce((m, c) => m.set(c.currency, (m.get(c.currency) ?? 0) + c.amount), new Map<Currency, number>())];
  const save = () => {
    if (!sel || amount <= 0 || busy.current) return;
    busy.current = true;
    settle(sel, amount);
    const asking = willBe === 'pending';
    toast(asking ? 'Marked as paid' : 'Payment recorded', 'success', asking ? `${nm(sel.to)} will be asked to confirm` : '');
    finish(() => goBack(group ? `/group/${group.id}` : '/'));
  };
  const cta = !sel ? '' : sel.to === me ? `Record ${formatMoney(amount, sel.currency)} received`
    : sel.from === me ? `I’ve paid ${formatMoney(amount, sel.currency)}` : `Mark ${formatMoney(amount, sel.currency)} as paid`;

  const listItem = (c: Candidate) => {
    const on = picked.includes(c.key);
    return (
      <Pressable key={c.key} onPress={() => { haptics.select(); choose(c); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
        className={`mb-2 min-h-16 flex-row items-center rounded-xl p-3 ${on ? 'bg-brand-soft' : 'bg-surface active:bg-surface-2'}`}>
        <View className="mr-2"><Icon name={on ? 'checkmark-circle' : 'ellipse'} filled={on} size={24} color={on ? '#447acb' : '#aaa195'} /></View>
        <Avatar user={user(c.from)} size={32} />
        <View className="mx-1"><Icon name="arrow-forward" size={14} /></View>
        <Avatar user={user(c.to)} size={32} />
        <View className="ml-3 flex-1">
          <Text className="text-sm text-ink"><Text className="font-medium">{nm(c.from)}</Text> {c.from === me ? 'pay' : 'pays'} <Text className="font-medium">{c.to === me ? 'you' : nm(c.to)}</Text></Text>
          <Text className="mt-0.5 text-[14px] text-muted">{c.groupId ? groups.find((g) => g.id === c.groupId)?.name : 'Non-group'}</Text>
          {pendingFor(c) > 0 && <Text className="mt-0.5 text-[14px] text-brand">{formatMoney(pendingFor(c), c.currency)} reported, waiting for confirmation</Text>}
        </View>
        <Text className="ml-2 text-right text-sm font-semibold text-ink">{formatMoney(c.amount, c.currency)}</Text>
      </Pressable>
    );
  };

  return (
    <KeyboardScreen>
      <KeyboardScroll contentContainerClassName="p-4 pb-8">
        {/* The amount first: several payments are each settled in full; one payment can be partial */}
        {chosen.length > 1 && (
          <View className="mb-4 items-center rounded-xl bg-surface py-5">
            <Text className="text-[14px] text-muted">{chosen.length} payments, each in full</Text>
            {/* never added across currencies: one total per currency */}
            <Text className="mt-1 text-center text-[28px] font-semibold tracking-tight text-ink">{manyTotals.map(([cur, v]) => formatMoney(v, cur)).join(' + ')}</Text>
          </View>
        )}
        {sel && (
          <Card className="mb-4">
            <View className="mb-3 flex-row items-center justify-center">
              <Avatar user={user(sel.from)} size={40} />
              <View className="mx-3"><Icon name="arrow-forward" size={20} /></View>
              <Avatar user={user(sel.to)} size={40} />
            </View>
            <Text className="mb-3 text-center text-[15px] text-ink"><Text className="font-medium">{nm(sel.from)}</Text> paid <Text className="font-medium">{sel.to === me ? 'you' : nm(sel.to)}</Text></Text>
            <Field label={`Amount (${sel.currency})`} accessibilityLabel={`Amount in ${sel.currency}`} value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" />
            {amount > sel.amount && <Banner ok={false} text={`${formatMoney(amount - sel.amount, sel.currency)} more than owed, so the balance flips the other way`} />}
            {amount > 0 && amount < sel.amount && <Banner ok text={`Partial payment, ${formatMoney(sel.amount - amount, sel.currency)} stays owed`} />}
            {sel.to !== me && (
              <Button small variant="ghost" icon="qr-code" title={`View ${nm(sel.to)}'s payment QR`} onPress={() => router.push({ pathname: '/payment-qr', params: { userId: sel.to } })} />
            )}
          </Card>
        )}

        <SectionTitle>{candidates.length > 1 ? 'Choose one or more payments' : 'Payment'}</SectionTitle>
        {candidates.map(listItem)}
        <Text className="mt-2 text-[14px] text-muted">
          {sel ? (willBe === 'pending'
            ? `${nm(sel.to)} confirms this before it counts towards balances.`
            : sel.to === me ? 'You’re the recipient, so this counts straight away.' : `${nm(sel.to)} isn’t on fracX, so this counts straight away.`)
            : 'Payments to people on fracX count once they confirm; the rest count straight away.'}
        </Text>
      </KeyboardScroll>
      <Footer>
        {chosen.length > 1 ? <Button title={`Record ${chosen.length} payments`} onPress={saveMany} done={done} />
          : <Button title={cta || 'Choose a payment'} onPress={save} disabled={!sel || amount <= 0} done={done} />}
      </Footer>
    </KeyboardScreen>
  );
}
