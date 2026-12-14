import { type ComponentRef, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useScrollToTop } from 'expo-router';
import { useStore, useMe, useFirstLoad } from '@/store';
import { friendBalances, groupBalances } from '@/core/balances/balances';
import { formatMoney } from '@/core/money/currency';
import { totalsByCurrency } from '@/core/insights/insightsCalculator';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { Avatar, Empty } from '@/shared/components/ui';
import { haptics } from '@/infrastructure/haptics';
import { RollingNumber } from '@/shared/components/RollingNumber';
import { FirstLoad, GroupsSkeleton } from '@/shared/components/Skeleton';
import { Dashboard } from '@/shared/components/DesktopViews';
import { ActivityRow } from '@/features/activity';

const QUICK: { icon: string; label: string; href: '/expense/add' | '/group/new' | '/settle' | '/expense/assistant' | '/expense/scan' }[] = [
  { icon: 'add-circle', label: 'Add expense', href: '/expense/add' },
  { icon: 'people', label: 'New group', href: '/group/new' },
  { icon: 'cash', label: 'Settle up', href: '/settle' },
  { icon: 'chatbubble-ellipses', label: 'Assistant', href: '/expense/assistant' },
  { icon: 'scan', label: 'Scan receipt', href: '/expense/scan' },
];

/** Home: balances per currency (never added across currencies), quick actions, the 3 biggest balances, the 3 latest activity entries. */
export default function HomeScreen() {
  const me = useMe();
  const loading = useFirstLoad();
  const desktop = useDesktop();
  const { users, groups, expenses, settlements, activity, defaultCurrency } = useStore();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scroll);

  const data = { expenses, settlements };
  const fb = friendBalances(data, groups, me, defaultCurrency);
  const totals = totalsByCurrency(fb);
  const active = groups.filter((g) => Object.values(groupBalances(data, g.id)).some((v) => v !== 0)).length;
  // The 3 people with the biggest open balance, whichever way it goes
  const top = users
    .filter((u) => u.id !== me && fb[u.id]?.total)
    .map((u) => ({ user: u, total: fb[u.id].total }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .slice(0, 3);
  const recent = [...activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);

  if (loading) return <FirstLoad state={loading} skeleton={<GroupsSkeleton />} what="Your balances" />;
  if (desktop) return <ScrollView className="flex-1 bg-canvas"><Dashboard /></ScrollView>;

  return (
    <ScrollView ref={scroll} className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-32">
      <View className="mb-3 rounded-xl bg-surface p-5">
        <View className="flex-row items-center justify-between">
          <Text className="text-[14px] text-muted">{totals.length ? 'Your balances' : 'Overall'}</Text>
          <Pressable onPress={() => { haptics.tap(); router.push('/insights'); }} accessibilityRole="button" hitSlop={12} className="flex-row items-center active:opacity-80">
            <Text className="text-[14px] font-medium text-brand">Insights</Text>
            <Icon name="chevron-forward" size={14} color="#447acb" />
          </Pressable>
        </View>
        {!totals.length && <Text className="mt-1 text-[28px] font-semibold tracking-tight text-ink">Settled up</Text>}
        {totals.map((t, i) => (
          <View key={t.currency} className={i ? 'mt-6' : 'mt-1'}>
            <View className="flex-row items-end justify-between">
              {/* Each digit rolls to its new value when the balance changes */}
              <RollingNumber size={32} value={t.net === 0 ? 'Even' : formatMoney(Math.abs(t.net), t.currency)}
                className={`text-[26px] font-semibold tracking-tight ${t.net > 0 ? 'text-owed' : t.net < 0 ? 'text-owe' : 'text-ink'}`} />
              <Text className="text-[13px] text-muted">{t.currency}, {t.net > 0 ? 'net owed to you' : t.net < 0 ? 'net you owe' : 'net'}</Text>
            </View>
            {t.owed + t.owe > 0 && (
              <>
                <View className="mt-3 h-1.5 flex-row overflow-hidden rounded-full bg-surface-2">
                  <View style={{ flex: t.owed }} className="bg-owed" />
                  <View style={{ flex: t.owe }} className="ml-0.5 bg-owe" />
                </View>
                <View className="mt-2 flex-row justify-between">
                  <Text className="text-[14px] text-muted">Owed to you <Text className="text-ink">{formatMoney(t.owed, t.currency)}</Text></Text>
                  <Text className="text-[14px] text-muted">You owe <Text className="text-ink">{formatMoney(t.owe, t.currency)}</Text></Text>
                </View>
              </>
            )}
          </View>
        ))}
        <Text className="mt-4 text-[13px] text-muted">{active} active group{active === 1 ? '' : 's'} with open balances</Text>
      </View>

      <View className="mb-3 flex-row justify-between">
        {QUICK.map((q) => (
          <Pressable key={q.href} onPress={() => { haptics.tap(); router.push(q.href); }} accessibilityRole="button" accessibilityLabel={q.label} className="w-[19%] items-center rounded-lg py-2 active:bg-surface">
            <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-2"><Icon name={q.icon} size={20} color="#faf9f7" /></View>
            <Text className="mt-1.5 text-center text-[12px] leading-[14px] text-muted" numberOfLines={2}>{q.label}</Text>
          </Pressable>
        ))}
      </View>

      {top.length > 0 && (
        <>
          <View className="mb-2 mt-3 flex-row items-center justify-between">
            <Text className="text-[14px] font-medium text-muted">Friends</Text>
            <Pressable onPress={() => { haptics.tap(); router.push('/friends'); }} accessibilityRole="button" accessibilityLabel="See all friends" hitSlop={12} className="active:opacity-80">
              <Text className="text-[14px] font-medium text-brand">View more</Text>
            </Pressable>
          </View>
          <View className="mb-3 overflow-hidden rounded-xl bg-surface">
            {top.map((f, i) => (
              <Pressable key={f.user.id} onPress={() => { haptics.tap(); router.push(`/friend/${f.user.id}`); }} accessibilityRole="button" accessibilityLabel={`${f.user.name}, ${f.total > 0 ? 'owes you' : 'you owe'} ${formatMoney(Math.abs(f.total), defaultCurrency)}`} className="min-h-[60px] flex-row items-center px-4 py-2.5 active:bg-surface-2">
                <Avatar user={f.user} size={36} />
                <Text className="ml-3 flex-1 text-[15px] text-ink" numberOfLines={1}>{f.user.name}</Text>
                <View className="ml-2 items-end">
                  <Text className={`text-[13px] font-medium ${f.total > 0 ? 'text-owed' : 'text-owe'}`}>{f.total > 0 ? 'owes you' : 'you owe'}</Text>
                  <Text className={`text-[17px] font-semibold tracking-tight ${f.total > 0 ? 'text-owed' : 'text-owe'}`}>{formatMoney(Math.abs(f.total), defaultCurrency)}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <View className="mb-2 mt-3 flex-row items-center justify-between">
        <Text className="text-[14px] font-medium text-muted">Recent activity</Text>
        <Pressable onPress={() => { haptics.tap(); router.push('/activity'); }} accessibilityRole="button" accessibilityLabel="See all activity" hitSlop={12} className="active:opacity-80">
          <Text className="text-[14px] font-medium text-brand">View more</Text>
        </Pressable>
      </View>
      {recent.length ? (
        <View className="gap-2">{recent.map((a) => <ActivityRow key={a.id} a={a} />)}</View>
      ) : (
        <Empty inline icon="time" title="Quiet so far" body="Expenses, payments and comments from your groups will show up here" action={{ label: 'Add an expense', onPress: () => router.push('/expense/add') }} />
      )}
    </ScrollView>
  );
}
