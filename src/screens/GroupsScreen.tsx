import { FlatList, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useStore, useMe, useFirstLoad } from '../store';
import { friendBalances, groupBalances, groupTransfers } from '../utils/balances';
import type { Currency } from '../types';
import { formatMoney } from '../utils/currency';
import { Text } from '../components/Text';
import { GroupTile, Icon } from '../components/icons';
import { FirstLoad, GroupsSkeleton } from '../components/Skeleton';
import { AvatarStack, BalanceLabel, Card, Empty, LedgerLine, Toggle } from '../components/ui';

export default function GroupsScreen() {
  const me = useMe();
  const loading = useFirstLoad();
  const { groups, users, expenses, settlements, defaultCurrency, updateGroup } = useStore();
  const data = { expenses, settlements };

  const fb = friendBalances(data, groups, me, defaultCurrency);
  const totals = Object.values(fb).map((f) => f.total);
  const short = (id: string) => {
    const [a, b] = (users.find((u) => u.id === id)?.name ?? '?').split(' ');
    return b ? `${a} ${b[0]}.` : a;
  };
  // "You owe Bikash T. Rs 125" / "Priya G. owes you Rs 2,210", top 2, then "Plus N more"
  const lines = (ls: { friend: string; amount: number; currency: Currency }[]) => (
    <View className="mt-3 gap-1">
      {ls.slice(0, 2).map((l, i) => (
        <LedgerLine key={i} amount={l.amount}>
          <Text className="text-[13px] text-muted" numberOfLines={1}>
            {l.amount > 0 ? `${short(l.friend)} owes you ` : `You owe ${short(l.friend)} `}
            <Text className={l.amount > 0 ? 'text-owed' : 'text-owe'}>{formatMoney(Math.abs(l.amount), l.currency)}</Text>
          </Text>
        </LedgerLine>
      ))}
      {ls.length > 2 && <Text className="pl-3 text-[13px] text-muted">Plus {ls.length - 2} more balance{ls.length > 3 ? 's' : ''}</Text>}
    </View>
  );
  const nonGroup = Object.entries(fb).flatMap(([friend, f]) => f.lines.filter((l) => !l.groupId).map((l) => ({ friend, amount: l.amount, currency: l.currency })));
  const owed = totals.filter((t) => t > 0).reduce((a, b) => a + b, 0);
  const owe = -totals.filter((t) => t < 0).reduce((a, b) => a + b, 0);
  const net = owed - owe;

  if (loading) return <FirstLoad state={loading} skeleton={<GroupsSkeleton />} what="Your groups" />;

  return (
    <FlatList
      className="flex-1 bg-canvas"
      contentContainerClassName="p-4 pb-32"
      data={groups}
      keyExtractor={(g) => g.id}
      ListHeaderComponent={
        groups.length ? (
          <View>
            {/* The one bright moment: your net position, with the owed/owe split drawn as a ledger bar */}
            <View className="mb-3 rounded-2xl border border-line bg-surface p-5">
              <Text className="text-[13px] text-muted">{net === 0 ? 'Overall' : net > 0 ? 'Overall, you are owed' : 'Overall, you owe'}</Text>
              <Text className={`mt-1 text-[34px] font-semibold tracking-tight ${net > 0 ? 'text-owed' : net < 0 ? 'text-owe' : 'text-ink'}`}>
                {net === 0 ? 'Settled up' : formatMoney(Math.abs(net), defaultCurrency)}
              </Text>
              {owed + owe > 0 && (
                <>
                  <View className="mt-4 h-1.5 flex-row overflow-hidden rounded-full bg-surface-2">
                    <View style={{ flex: owed }} className="bg-owed" />
                    <View style={{ flex: owe }} className="ml-0.5 bg-owe" />
                  </View>
                  <View className="mt-2 flex-row justify-between">
                    <Text className="text-[13px] text-muted">Owed to you <Text className="text-ink">{formatMoney(owed, defaultCurrency)}</Text></Text>
                    <Text className="text-[13px] text-muted">You owe <Text className="text-ink">{formatMoney(owe, defaultCurrency)}</Text></Text>
                  </View>
                </>
              )}
            </View>
            <Pressable onPress={() => router.push('/group/new')} accessibilityRole="button" className="mb-6 h-12 flex-row items-center justify-center rounded-full bg-surface active:bg-surface-2">
              <Icon name="add" color="#ffffff" />
              <Text className="ml-1.5 text-[15px] font-medium text-ink">Start a new group</Text>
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
          title="Your groups will show here"
          body="A group keeps its own balances, like a shared flat, a trip or an office lunch club"
          action={{ label: 'Start a group', onPress: () => router.push('/group/new') }}
        />
      }
      ItemSeparatorComponent={() => <View className="h-3" />}
      renderItem={({ item: g }) => {
        const mineNet = groupBalances(data, g.id)[me] ?? 0;
        const mine = groupTransfers(data, g)
          .filter((t) => t.from === me || t.to === me)
          .map((t) => ({ friend: t.from === me ? t.to : t.from, amount: t.from === me ? -t.amount : t.amount, currency: g.currency }));
        return (
          <Card onPress={() => router.push(`/group/${g.id}`)}>
            <View className="flex-row items-center">
              <GroupTile group={g} />
              <View className="ml-3 flex-1">
                <Text className="text-[15px] font-semibold text-ink" numberOfLines={1}>{g.name}</Text>
                <View className="mt-0.5"><BalanceLabel amount={mineNet} currency={g.currency} /></View>
              </View>
              <AvatarStack users={g.memberIds.map((id) => users.find((u) => u.id === id))} />
            </View>
            {mine.length > 0 && lines(mine)}
            <View className="mt-4 flex-row items-center justify-between border-t border-line pt-3">
              <Text className="text-[13px] text-muted">{g.currency} · {g.memberIds.length} members</Text>
              <View className="flex-row items-center">
                <Text className="mr-2 text-[13px] text-muted">Simplify debts</Text>
                {/* Own press target: on web the switch's click would otherwise also open the group */}
                <Pressable onPress={() => {}} accessible={false}>
                  <Toggle
                    value={g.simplifyDebts}
                    onValueChange={(v) => updateGroup(g.id, { simplifyDebts: v })}
                    style={{ transform: [{ scale: 0.8 }] }}
                    accessibilityLabel={`Simplify debts in ${g.name}`}
                  />
                </Pressable>
              </View>
            </View>
          </Card>
        );
      }}
    />
  );
}
