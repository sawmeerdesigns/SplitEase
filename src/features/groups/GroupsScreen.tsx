import { useRef } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useMotion } from '@/shared/components/motion';
import { router, useScrollToTop } from 'expo-router';
import { useStore, useMe, useFirstLoad } from '@/store';
import { friendBalances, groupBalances, groupTransfers } from '@/core/balances/balances';
import type { Currency, Group } from '@/core/types';
import { formatMoney } from '@/core/money/currency';
import { Text } from '@/shared/components/Text';
import { GroupTile, Icon } from '@/shared/components/icons';
import { FirstLoad, GroupsSkeleton } from '@/shared/components/Skeleton';
import { haptics } from '@/infrastructure/haptics';
import { AvatarStack, BalanceLabel, Card, Empty, Toggle, rowed } from '@/shared/components/ui';

export default function GroupsScreen() {
  const motion = useMotion();
  const me = useMe();
  const loading = useFirstLoad();
  const { groups, users, expenses, settlements, defaultCurrency, updateGroup } = useStore();
  const data = { expenses, settlements };

  const fb = friendBalances(data, groups, me, defaultCurrency);
  const short = (id: string) => {
    const [a, b] = (users.find((u) => u.id === id)?.name ?? '?').split(' ');
    return b ? `${a} ${b[0]}.` : a;
  };
  // "You owe Bikash T. Rs 125" / "Priya G. owes you Rs 2,210", top 2, then "Plus N more"
  const lines = (ls: { friend: string; amount: number; currency: Currency }[]) => (
    <View className="mt-3 gap-1">
      {ls.slice(0, 2).map((l, i) => (
        <View key={i}>
          <Text className="text-[13px] text-muted" numberOfLines={1}>
            {l.amount > 0 ? `${short(l.friend)} owes you ` : `You owe ${short(l.friend)} `}
            <Text className={l.amount > 0 ? 'text-owed' : 'text-owe'}>{formatMoney(Math.abs(l.amount), l.currency)}</Text>
          </Text>
        </View>
      ))}
      {ls.length > 2 && <Text className="text-[13px] text-muted">Plus {ls.length - 2} more balance{ls.length > 3 ? 's' : ''}</Text>}
    </View>
  );
  const list = useRef<FlatList<Group>>(null);
  useScrollToTop(list);
  const nonGroup = Object.entries(fb).flatMap(([friend, f]) => f.lines.filter((l) => !l.groupId).map((l) => ({ friend, amount: l.amount, currency: l.currency })));

  if (loading) return <FirstLoad state={loading} skeleton={<GroupsSkeleton />} what="Your groups" />;

  return (
    <Animated.FlatList
      itemLayoutAnimation={motion.layout}
      ref={list}
      className="flex-1 bg-canvas"
      contentContainerClassName="p-4 pb-32"
      data={groups}
      keyExtractor={(g) => g.id}
      ListHeaderComponent={
        groups.length ? (
          <View className="mb-2 flex-row items-center justify-between">
            <Text className="text-[13px] font-medium text-muted">{groups.length} {groups.length === 1 ? 'group' : 'groups'}</Text>
            <Pressable onPress={() => { haptics.tap(); router.push('/group/new'); }} accessibilityRole="button" hitSlop={12} className="flex-row items-center active:opacity-80">
              <Icon name="add" size={16} color="#447acb" />
              <Text className="ml-0.5 text-[13px] font-medium text-brand">New group</Text>
            </Pressable>
          </View>
        ) : undefined
      }
      ListFooterComponent={
        nonGroup.length ? (
          <View className="mt-3">
            <Card onPress={() => router.push('/(tabs)/friends')}>
              <View className="flex-row items-center">
                <View className="h-12 w-12 items-center justify-center rounded-xl bg-surface-2"><Icon name="swap-horizontal" size={22} /></View>
                <View className="ml-3 flex-1">
                  <Text className="text-[15px] font-semibold text-ink">Non-group expenses</Text>
                  <Text className="mt-0.5 text-[13px] text-muted">One-on-one with friends</Text>
                </View>
                <Icon name="chevron-forward" size={16} />
              </View>
              {lines([...nonGroup].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)))}
            </Card>
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <Empty
          icon="people"
          title="No groups yet"
          body="Make one for a flat, a trip or a lunch crew and split costs in seconds"
          action={{ label: 'Start a group', onPress: () => router.push('/group/new') }}
          // The non-group card follows: don't push it under the tab bar with a screen-height spacer
          inline={nonGroup.length > 0}
        />
      }
      ItemSeparatorComponent={() => <View className="h-3" />}
      renderItem={rowed(({ item: g }) => {
        const mineNet = groupBalances(data, g.id)[me] ?? 0;
        const mine = groupTransfers(data, g)
          .filter((t) => t.from === me || t.to === me)
          .map((t) => ({ friend: t.from === me ? t.to : t.from, amount: t.from === me ? -t.amount : t.amount, currency: g.currency }));
        return (
          <Card onPress={() => router.push(`/group/${g.id}`)}>
            <View className="flex-row items-center">
              <GroupTile group={g} tag={`group-${g.id}`} />
              <View className="ml-3 flex-1">
                <Text className="text-[15px] font-semibold text-ink" numberOfLines={2}>{g.name}</Text>
                <View className="mt-0.5"><BalanceLabel amount={mineNet} currency={g.currency} /></View>
              </View>
              <AvatarStack users={g.memberIds.map((id) => users.find((u) => u.id === id))} />
            </View>
            {mine.length > 0 && lines(mine)}
            <View className="mt-4 flex-row items-center justify-between">
              <Text className="text-[13px] text-muted">{g.currency}, {g.memberIds.length} members</Text>
              <View className="flex-row items-center">
                <Text className="mr-2 text-[13px] text-muted">Simplify debts</Text>
                {/* Own press target: on web the switch's click would otherwise also open the group */}
                <Pressable onPress={() => {}} accessible={false}>
                  <Toggle
                    value={g.simplifyDebts}
                    onValueChange={(v) => updateGroup(g.id, { simplifyDebts: v })}
                    accessibilityLabel={`Simplify debts in ${g.name}`}
                  />
                </Pressable>
              </View>
            </View>
          </Card>
        );
      })}
    />
  );
}
