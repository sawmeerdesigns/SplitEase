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
import { FirstLoad, GroupsSkeleton } from '@/shared/components/Skeleton';
import { StatCards } from '@/shared/components/DesktopViews';
import { ActivityRow } from '@/features/activity';

const QUICK: { icon: string; label: string; href: '/expense/add' | '/group/new' | '/settle' | '/expense/assistant' | '/expense/scan' }[] = [
  { icon: 'add-circle', label: 'Add expense', href: '/expense/add' },
  { icon: 'people', label: 'New group', href: '/group/new' },
  { icon: 'cash', label: 'Settle up', href: '/settle' },
  { icon: 'chatbubble-ellipses', label: 'Assistant', href: '/expense/assistant' },
  { icon: 'scan', label: 'Scan receipt', href: '/expense/scan' },
];

/** Home: balances per currency (never added across currencies), quick actions, the 3 latest activity entries. */
export default function HomeScreen() {
  const me = useMe();
  const loading = useFirstLoad();
  const desktop = useDesktop();
  const { groups, expenses, settlements, activity, defaultCurrency } = useStore();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scroll);

  const data = { expenses, settlements };
  const fb = friendBalances(data, groups, me, defaultCurrency);
  const totals = totalsByCurrency(fb);
  const active = groups.filter((g) => Object.values(groupBalances(data, g.id)).some((v) => v !== 0)).length;
  const recent = [...activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);

  if (loading) return <FirstLoad state={loading} skeleton={<GroupsSkeleton />} what="Your balances" />;

  return (
    <ScrollView ref={scroll} className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-32">
      {desktop ? <StatCards totals={totals} active={active} /> : <View className="mb-3 rounded-2xl border border-line bg-surface p-5">
        <View className="flex-row items-center justify-between">
          <Text className="text-[13px] text-muted">{totals.length ? 'Your balances' : 'Overall'}</Text>
          <Pressable onPress={() => router.push('/insights')} accessibilityRole="button" hitSlop={8} className="flex-row items-center">
            <Text className="text-[13px] font-medium text-brand">Insights</Text>
            <Icon name="chevron-forward" size={14} color="#0099ff" />
          </Pressable>
        </View>
        {!totals.length && <Text className="mt-1 text-[28px] font-semibold tracking-tight text-ink">Settled up</Text>}
        {totals.map((t, i) => (
          <View key={t.currency} className={i ? 'mt-4 border-t border-line pt-4' : 'mt-1'}>
            <View className="flex-row items-baseline justify-between">
              <Text className={`text-[26px] font-semibold tracking-tight ${t.net > 0 ? 'text-owed' : t.net < 0 ? 'text-owe' : 'text-ink'}`}>
                {t.net === 0 ? 'Even' : formatMoney(Math.abs(t.net), t.currency)}
              </Text>
              <Text className="text-xs text-muted">{t.currency} · {t.net > 0 ? 'net owed to you' : t.net < 0 ? 'net you owe' : 'net'}</Text>
            </View>
            {t.owed + t.owe > 0 && (
              <>
                <View className="mt-3 h-1.5 flex-row overflow-hidden rounded-full bg-surface-2">
                  <View style={{ flex: t.owed }} className="bg-owed" />
                  <View style={{ flex: t.owe }} className="ml-0.5 bg-owe" />
                </View>
                <View className="mt-2 flex-row justify-between">
                  <Text className="text-[13px] text-muted">Owed to you <Text className="text-ink">{formatMoney(t.owed, t.currency)}</Text></Text>
                  <Text className="text-[13px] text-muted">You owe <Text className="text-ink">{formatMoney(t.owe, t.currency)}</Text></Text>
                </View>
              </>
            )}
          </View>
        ))}
        <Text className="mt-4 text-xs text-muted">{active} active group{active === 1 ? '' : 's'} with open balances</Text>
      </View>}

      <View className="mb-3 flex-row justify-between">
        {QUICK.map((q) => (
          <Pressable key={q.href} onPress={() => router.push(q.href)} accessibilityRole="button" accessibilityLabel={q.label} className="w-[19%] items-center rounded-2xl py-2 active:bg-surface">
            <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-2"><Icon name={q.icon} size={20} color="#ffffff" /></View>
            <Text className="mt-1.5 text-center text-[11px] text-muted" numberOfLines={1}>{q.label}</Text>
          </Pressable>
        ))}
      </View>

      <View className="mb-2 mt-3 flex-row items-center justify-between">
        <Text className="text-[13px] font-medium text-muted">Recent activity</Text>
        <Pressable onPress={() => router.push('/activity')} accessibilityRole="button" accessibilityLabel="See all activity" hitSlop={8}>
          <Text className="text-[13px] font-medium text-brand">See all</Text>
        </Pressable>
      </View>
      {recent.length ? (
        <View className="gap-2">{recent.map((a) => <ActivityRow key={a.id} a={a} />)}</View>
      ) : (
        <Text className="text-[13px] text-muted">Expenses, payments and comments will show here</Text>
      )}
    </ScrollView>
  );
}
