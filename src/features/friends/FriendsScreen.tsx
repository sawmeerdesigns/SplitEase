import { useRef, useState } from 'react';
import { FlatList, Linking, Pressable, Share, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useMotion } from '@/shared/components/motion';
import { router, useScrollToTop } from 'expo-router';
import { createURL } from 'expo-linking';
import { useStore, useMe, useFirstLoad } from '@/store';
import { friendBalances } from '@/core/balances/balances';
import { formatMoney } from '@/core/money/currency';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { FirstLoad, RowsSkeleton } from '@/shared/components/Skeleton';
import { Avatar, Card, Empty, notify, Input, rowed } from '@/shared/components/ui';
import type { Currency, User } from '@/core/types';
import { haptics } from '@/infrastructure/haptics';

export async function sendReminder(u: User, amount: number, currency: Currency, log: (id: string) => void) {
  // The link opens Settle up in their fracX app on the payment to me, amount filled in.
  const me = useStore.getState().session?.userId ?? '';
  const link = createURL('settle', { queryParams: { friendId: me, from: u.id, to: me } });
  const message = `Hi ${u.name.split(' ')[0]}, a reminder from fracX: you owe me ${formatMoney(amount, currency)}. Settle up when you can: ${link}`;
  try {
    const r = await Share.share({ message });
    if (r && r.action !== Share.sharedAction) return; // dismissed: nothing sent, nothing to log (web resolves undefined)
  } catch (err: any) {
    if (err?.name === 'AbortError') return; // web share sheet cancelled
    // No share sheet (e.g. desktop Firefox): fall back to email.
    try {
      await Linking.openURL(`mailto:${u.email}?subject=${encodeURIComponent('fracX reminder')}&body=${encodeURIComponent(message)}`);
    } catch {
      return notify('Couldn’t open a share sheet or email app', message);
    }
  }
  log(u.id);
}

export default function FriendsScreen() {
  const motion = useMotion();
  const me = useMe();
  const scroll = useRef<FlatList<(typeof shown)[number]>>(null);
  useScrollToTop(scroll);
  const loading = useFirstLoad();
  const { users, groups, expenses, settlements, defaultCurrency, hiddenFriendIds, logReminder } = useStore();
  const [q, setQ] = useState('');
  const balances = friendBalances({ expenses, settlements }, groups, me, defaultCurrency);
  const friends = users
    .filter((u) => u.id !== me)
    .map((u) => ({ user: u, ...(balances[u.id] ?? { total: 0, lines: [] }) }))
    .filter((f) => !hiddenFriendIds.includes(f.user.id) || f.lines.length > 0) // removed friends come back if a balance appears
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
  const needle = q.trim().toLowerCase();
  const shown = needle ? friends.filter((f) => f.user.name.toLowerCase().includes(needle) || f.user.email.toLowerCase().includes(needle)) : friends;

  const overall = friends.reduce((a, f) => a + f.total, 0);

  if (loading) return <FirstLoad state={loading} skeleton={<RowsSkeleton />} what="Your friends" />;

  return (
    <Animated.FlatList
      itemLayoutAnimation={motion.layout}
      ref={scroll}
      className="flex-1 bg-canvas"
      contentContainerClassName="p-4 pb-32"
      data={shown}
      keyExtractor={(f) => f.user.id}
      ListHeaderComponent={
        friends.length ? (
          <>
            <Text className="text-[13px] text-muted">{overall === 0 ? 'Overall' : overall > 0 ? 'Overall, you are owed' : 'Overall, you owe'}</Text>
            <Text className={`mb-4 mt-1 text-[28px] font-semibold tracking-tight ${overall > 0 ? 'text-owed' : overall < 0 ? 'text-owe' : 'text-ink'}`}>
              {overall === 0 ? 'All settled up' : formatMoney(Math.abs(overall), defaultCurrency)}
            </Text>
            <Pressable onPress={() => { haptics.tap(); router.push('/friend/new'); }} accessibilityRole="button" className="mb-6 h-12 flex-row items-center justify-center rounded-lg bg-surface active:bg-surface-2">
              <Icon name="person-add" color="#faf9f7" />
              <Text className="ml-2 text-[15px] font-medium text-ink">Add a friend or guest</Text>
            </Pressable>
            <View className="mb-4 h-12 flex-row items-center rounded-lg bg-surface px-3.5">
              <Icon name="search" size={16} />
              <Input value={q} onChangeText={setQ} placeholder="Search your friends" returnKeyType="search" className="ml-2 h-full flex-1 text-[16px] text-ink" accessibilityLabel="Search your friends" autoCapitalize="none" />
            </View>
          </>
        ) : undefined
      }
      ListEmptyComponent={
        needle && friends.length ? <Empty icon="search" title="No luck there" body={`No friend called “${q.trim()}”. Add them by email instead`} action={{ label: 'Add a friend', onPress: () => router.push('/friend/new') }} /> : <Empty
          icon="person-add"
          title="No friends here yet"
          body="Add someone to split costs one-on-one or bring them into a group"
          action={{ label: 'Add a friend', onPress: () => router.push('/friend/new') }}
        />
      }
      ItemSeparatorComponent={() => <View className="h-3" />}
      renderItem={rowed(({ item: f }) => (
        <Card onPress={() => router.push(`/friend/${f.user.id}`)}>
          <View className="flex-row items-center">
            <Avatar user={f.user} size={44} tag={`friend-${f.user.id}`} />
            {/* The balance is the headline; name and Remind stay quiet */}
            <View className="ml-3 flex-1">
              <Text className="text-[15px] text-ink" numberOfLines={1}>{f.user.name}{f.user.guest ? <Text className="text-xs text-muted">, guest</Text> : null}</Text>
              {f.total > 0 && (
                <Pressable onPress={() => { haptics.tap(); sendReminder(f.user, f.total, defaultCurrency, logReminder); }} accessibilityRole="button" accessibilityLabel={`Remind ${f.user.name}`} className="h-11 flex-row items-center self-start active:opacity-80">
                  <Icon name="notifications" size={16} />
                  <Text className="ml-1 text-[13px] text-muted">Remind</Text>
                </Pressable>
              )}
            </View>
            <View className="ml-2 items-end">
              {f.total === 0 ? <Text className="text-sm text-muted">Settled up</Text> : (
                <>
                  <Text className={`text-[13px] font-medium ${f.total > 0 ? 'text-owed' : 'text-owe'}`}>{f.total > 0 ? 'owes you' : 'you owe'}</Text>
                  <Text className={`text-[20px] font-semibold tracking-tight ${f.total > 0 ? 'text-owed' : 'text-owe'}`}>{formatMoney(Math.abs(f.total), defaultCurrency)}</Text>
                </>
              )}
            </View>
          </View>
          {f.lines.length > 0 && (
            // Indented to the name column (avatar 44 + gap 12), so the ledger lines align under the text
            <View className="ml-14 mt-3 gap-1">
              {f.lines.map((l, i) => (
                <View key={i}>
                  <Text className="text-[13px] text-muted">
                    {l.groupId ? groups.find((g) => g.id === l.groupId)?.name : 'Non-group'},{' '}
                    <Text className={l.amount > 0 ? 'text-owed' : 'text-owe'}>
                      {l.amount > 0 ? 'owes you' : 'you owe'} {formatMoney(Math.abs(l.amount), l.currency)}
                    </Text>
                  </Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      ))}
    />
  );
}
