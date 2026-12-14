import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useStore, useMe } from '@/store';
import { ShareBalanceButton } from '@/features/balance-share';
import { friendBalances } from '@/core/balances/balances';
import { pairwiseDebts } from '@/core/debt-simplification/debtSimplifier';
import { formatMoney } from '@/core/money/currency';
import { Text } from '@/shared/components/Text';
import { CategoryTile } from '@/shared/components/icons';
import { Avatar, Banner, Button, Card, DateStamp, Disclosure, Empty, Field, confirm, notify, Row } from '@/shared/components/ui';
import { RollingNumber } from '@/shared/components/RollingNumber';
import { SettlementCard } from '@/shared/components/SettlementCard';
import { distinguishing } from '@/core/people/people';
import { findProfileByEmail, linkGuestRemote } from '@/infrastructure/supabase/repositories/friends.repo';
import { sendReminder } from './FriendsScreen';
import type { Expense, Settlement, User } from '@/core/types';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { LedgerTable } from '@/shared/components/DesktopViews';

type Item = { kind: 'e'; date: string; e: Expense; net: number } | { kind: 's'; date: string; s: Settlement };

/** Full, uncapped history between you and one friend across every group, non-group, settled or not. */
export default function FriendDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { users, groups, expenses, settlements, defaultCurrency, hiddenFriendIds, logReminder, removeFriend } = useStore();
  const desktop = useDesktop();
  const friend = users.find((u) => u.id === id);
  if (!friend) return <Empty icon="person" title="We can’t find this friend" body="They may have been removed, or haven’t synced yet" action={{ label: 'Back to friends', onPress: () => router.replace('/(tabs)/friends') }} />;

  const bal = friendBalances({ expenses, settlements }, groups, me, defaultCurrency)[friend.id] ?? { total: 0, lines: [] };
  const first = friend.name.split(' ')[0];
  const involves = (e: Expense, uid: string) => e.payers.some((p) => p.userId === uid) || e.splits.some((s) => s.userId === uid);

  // + = friend owes me for this one expense
  const netWith = (e: Expense) =>
    pairwiseDebts([e]).reduce((a, t) => a + (t.from === friend.id && t.to === me ? t.amount : t.from === me && t.to === friend.id ? -t.amount : 0), 0);

  const items: Item[] = [
    ...expenses.filter((e) => involves(e, me) && involves(e, friend.id)).map((e) => ({ kind: 'e' as const, date: e.date, e, net: netWith(e) })),
    ...settlements
      .filter((s) => (s.fromId === me && s.toId === friend.id) || (s.fromId === friend.id && s.toId === me))
      .map((s) => ({ kind: 's' as const, date: s.date, s })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const monthOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const groupName = (gid: string | null) => (gid ? groups.find((g) => g.id === gid)?.name ?? 'Group' : 'Non-group');

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="pb-28">
      <Stack.Screen options={{ title: friend.name }} />
      <View className="px-4 pb-2 pt-4">
        <View className="flex-row items-center">
          <Avatar user={friend} size={64} tag={`friend-${friend.id}`} />
          <View className="ml-4 flex-1">
            <Text className="text-[22px] font-semibold tracking-tight text-ink">{friend.name}</Text>
            <Text className="mt-0.5 text-[14px] text-muted">{distinguishing(friend, me)}</Text>
          </View>
        </View>
        <View className="mt-5 rounded-xl bg-surface p-5">
          <Text className="text-[14px] text-muted">{bal.total === 0 ? 'Overall' : bal.total > 0 ? `${first} owes you` : `You owe ${first}`}</Text>
          <View className="mt-1">
            <RollingNumber size={34} value={bal.total === 0 ? 'Settled up' : formatMoney(Math.abs(bal.total), defaultCurrency)}
              className={`text-[28px] font-semibold tracking-tight ${bal.total > 0 ? 'text-owed' : bal.total < 0 ? 'text-owe' : 'text-ink'}`} />
          </View>
          {bal.lines.length > 0 && (
            <View className="mt-3 gap-1">
              {bal.lines.map((l, i) => (
                <View key={i}>
                  <Text className="text-[14px] text-muted">
                    <Text className={l.amount > 0 ? 'text-owed' : 'text-owe'}>{formatMoney(Math.abs(l.amount), l.currency)}</Text>
                    {l.groupId ? ` in ${groupName(l.groupId)}` : ' in non-group expenses'}
                  </Text>
                </View>
              ))}
            </View>
          )}
          {/* The primary action gets its own full-width row, so no label wraps inside a pill */}
          {bal.lines.length > 0 && <View className="mt-5"><Button title="Settle up" onPress={() => router.push({ pathname: '/settle', params: { friendId: friend.id } })} /></View>}
          <View className={`${bal.lines.length ? 'mt-2' : 'mt-5'} flex-row gap-2`}>
            {bal.total > 0 && <View className="flex-1"><Button variant="secondary" title="Remind" onPress={() => sendReminder(friend, bal.total, defaultCurrency, logReminder)} /></View>}
            <View className="flex-1"><Button variant={bal.lines.length ? 'secondary' : 'primary'} icon="add" title="Expense" onPress={() => router.push({ pathname: '/expense/add', params: { friendId: friend.id } })} /></View>
            {desktop && bal.lines.length > 0 && <View className="flex-1"><ShareBalanceButton kind="friend" subjectId={friend.id} small={false} /></View>}
          </View>
          {!desktop && bal.lines.length > 0 && <View className="mt-2"><ShareBalanceButton kind="friend" subjectId={friend.id} /></View>}
          {!friend.guest && (
            <View className="mt-2"><Button small variant="ghost" icon="qr-code" title={`View ${first}'s payment QR`} onPress={() => router.push({ pathname: '/payment-qr', params: { userId: friend.id } })} /></View>
          )}
        </View>
      </View>

      {friend.guest?.createdBy === me && <LinkGuest guest={friend} />}

      {!hiddenFriendIds.includes(friend.id) && (
        <View className="px-4 pt-4">
          {bal.lines.length === 0 ? (
            <Button small variant="danger" icon="person-remove" title={`Remove ${first} from friends`} onPress={async () => {
              if (!(await confirm(`Remove ${friend.name}?`, `${first} leaves your Friends list on this device. Shared history stays, and they come back if a new balance appears.`))) return;
              removeFriend(friend.id);
              router.replace('/(tabs)/friends');
            }} />
          ) : (
            <Text className="text-center text-[13px] text-muted">Settle up with {first} to be able to remove them from your friends</Text>
          )}
        </View>
      )}

      {desktop && (
        <View className="px-4 pt-4">
          <LedgerTable
            label={`History with ${friend.name}`}
            showGroup
            title={items.length ? `${items.length} ${items.length === 1 ? 'entry' : 'entries'}` : undefined}
            items={items.map((it) => (it.kind === 'e' ? { kind: 'e' as const, e: it.e, net: it.net, involved: true } : { kind: 's' as const, s: it.s }))}
            empty={<Empty inline icon="receipt" title="Nothing shared yet" body={`Expenses with ${first}, in any group, will appear here`} action={{ label: 'Add an expense', onPress: () => router.push({ pathname: '/expense/add', params: { friendId: friend.id } }) }} />}
          />
        </View>
      )}

      {!desktop && <View className="px-4 pt-2">
        {items.length > 0 && <Text className="mt-3 text-[13px] text-muted">{items.length} {items.length === 1 ? 'entry' : 'entries'}</Text>}
        {items.length === 0 && (
          <Empty inline icon="receipt" title="Nothing shared yet" body={`Expenses with ${first}, in any group, will appear here`} action={{ label: 'Add an expense', onPress: () => router.push({ pathname: '/expense/add', params: { friendId: friend.id } }) }} />
        )}
        {items.map((it, i) => {
          const showMonth = i === 0 || monthOf(items[i - 1].date) !== monthOf(it.date);
          const d = new Date(it.date);
          return (
            <Row key={it.kind === 'e' ? it.e.id : it.s.id} index={i}>
              {showMonth && <Text className="mb-2 mt-6 text-[15px] font-semibold text-ink">{monthOf(it.date)}</Text>}
              {it.kind === 'e' ? (
                <Card className={`mb-2 flex-row items-center p-3 ${it.e.deletedAt ? 'opacity-50' : ''}`} onPress={() => router.push(`/expense/${it.e.id}`)}>
                  <DateStamp d={d} />
                  <CategoryTile category={it.e.category} />
                  <View className="ml-3 flex-1">
                    <Text className={`text-[15px] font-medium text-ink ${it.e.deletedAt ? 'line-through' : ''}`} numberOfLines={2}>{it.e.description}</Text>
                    {/* Only the names truncate; the amount always shows in full */}
                    <View className="mt-0.5 flex-row">
                      <Text className="shrink text-[13px] text-muted" numberOfLines={1}>
                        {groupName(it.e.groupId)}, {it.e.payers.length > 1 ? `${it.e.payers.length} paid` : `${it.e.payers[0]?.userId === me ? 'You' : users.find((u) => u.id === it.e.payers[0]?.userId)?.name.split(' ')[0]} paid`}
                      </Text>
                      <Text className="ml-1 shrink-0 text-[13px] text-muted">{formatMoney(it.e.amount, it.e.currency)}</Text>
                    </View>
                  </View>
                  <View className="ml-2 min-w-20 items-end">
                    <Text className={`text-[12px] ${it.e.deletedAt ? 'text-muted' : it.net > 0 ? 'text-owed' : it.net < 0 ? 'text-owe' : 'text-muted'}`}>
                      {it.e.deletedAt ? 'deleted' : it.net > 0 ? 'you lent' : it.net < 0 ? 'you borrowed' : 'no balance'}
                    </Text>
                    {it.net !== 0 && <Text className={`text-sm font-semibold ${it.e.deletedAt ? 'text-muted' : it.net > 0 ? 'text-owed' : 'text-owe'}`}>{formatMoney(Math.abs(it.net), it.e.currency)}</Text>}
                  </View>
                </Card>
              ) : (
                <SettlementCard s={it.s} />
              )}
            </Row>
          );
        })}
      </View>}
    </ScrollView>
  );
}

/** Guest -> account: look the account up, show exactly who it is, then move everything after an explicit OK. */
function LinkGuest({ guest }: { guest: User }) {
  const { session, users, linkGuest } = useStore();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const link = async () => {
    setError('');
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setError('Enter their account email');
    setBusy(true);
    try {
      const target = session?.mode === 'cloud' ? await findProfileByEmail(e) : users.find((u) => !u.guest && u.email.toLowerCase() === e) ?? null;
      if (!target) return setError(session?.mode === 'cloud' ? 'No fracX account uses that email' : 'No one in this demo workspace uses that email');
      const ok = await confirm(
        `Link ${guest.name} to ${target.name}?`,
        `Every expense, group and payment of guest “${guest.name}” moves to ${target.name} (${target.email}). Balances stay the same. This can’t be undone.`,
      );
      if (!ok) return;
      if (session?.mode === 'cloud') await linkGuestRemote(guest.id, target.id);
      else linkGuest(guest.id, target.id);
      notify('Linked', `${guest.name}’s history now belongs to ${target.name}.`);
      router.replace(`/friend/${target.id}`);
    } catch (err: any) {
      setError(err?.message ?? 'Linking failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="px-4">
      <Disclosure title="Link to a fracX account" summary={`When ${guest.name.split(' ')[0]} signs up, move their history to the account`}>
        <View className="mt-3">
          <Field label="Their account email" value={email} onChangeText={setEmail} placeholder="name@example.com" autoCapitalize="none" keyboardType="email-address" />
          {!!error && <Banner ok={false} text={error} />}
          <Button variant="secondary" icon="link" title="Find and link" pending={busy && 'Linking…'} onPress={link} />
        </View>
      </Disclosure>
    </View>
  );
}
