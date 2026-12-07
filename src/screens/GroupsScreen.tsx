import { FlatList, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useStore, useMe, useFirstLoad } from '../store';
import { friendBalances, groupBalances, groupTransfers } from '../utils/balances';
import type { Currency } from '../types';
import { formatMoney } from '../utils/currency';
import { Text } from '../components/Text';
import { GroupTile, Icon } from '../components/icons';
import { FirstLoad, GroupsSkeleton } from '../components/Skeleton';
import { AvatarStack, BalanceLabel, Card, Empty, LedgerLine, Toggle, relDate } from '../components/ui';
import { totalsByCurrency } from '../utils/insights';
import { statusOf } from '../utils/settlements';
import { useDesktop } from '../utils/useDesktop';
import { StatCards } from '../components/DesktopViews';

export default function GroupsScreen() {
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
  const active = groups.filter((g) => Object.values(groupBalances(data, g.id)).some((v) => v !== 0)).length;

  if (loading) return <FirstLoad state={loading} skeleton={<GroupsSkeleton />} what="Your groups" />;

  return (
    <FlatList
      className="flex-1 bg-canvas"
      contentContainerClassName="p-4 pb-32"
      data={groups}
      keyExtractor={(g) => g.id}
      ListHeaderComponent={
        <View>
          <Dashboard fb={fb} active={active} />
          {groups.length > 0 && <Text className="mb-2 mt-3 text-[13px] font-medium text-muted">Groups · {groups.length}</Text>}
        </View>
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

const QUICK: { icon: string; label: string; href: '/expense/add' | '/group/new' | '/settle' | '/expense/assistant' | '/expense/scan' }[] = [
  { icon: 'add-circle', label: 'Add expense', href: '/expense/add' },
  { icon: 'people', label: 'New group', href: '/group/new' },
  { icon: 'cash', label: 'Settle up', href: '/settle' },
  { icon: 'chatbubble-ellipses', label: 'Assistant', href: '/expense/assistant' },
  { icon: 'scan', label: 'Scan receipt', href: '/expense/scan' },
];

/** Dashboard: balances per currency (never added across currencies), quick actions, recent transactions. */
function Dashboard({ fb, active }: { fb: ReturnType<typeof friendBalances>; active: number }) {
  const me = useMe();
  const { expenses, settlements, users, groups } = useStore();
  const desktop = useDesktop();
  const totals = totalsByCurrency(fb);
  const first = (id: string) => (id === me ? 'You' : users.find((u) => u.id === id)?.name.split(' ')[0] ?? 'Someone');
  const recent = [
    ...expenses.filter((e) => !e.deletedAt && [...e.payers, ...e.splits].some((x) => x.userId === me)).map((e) => ({
      id: e.id, date: e.date, icon: 'receipt', title: e.description, sub: groups.find((g) => g.id === e.groupId)?.name ?? 'Non-group',
      amount: formatMoney(e.amount, e.currency), href: `/expense/${e.id}`,
    })),
    ...settlements.filter((x) => x.fromId === me || x.toId === me).map((x) => ({
      id: x.id, date: x.date, icon: 'cash', title: `${first(x.fromId)} paid ${x.toId === me ? 'you' : first(x.toId)}`, sub: statusOf(x) === 'confirmed' ? 'Payment' : `Payment · ${statusOf(x)}`,
      amount: formatMoney(x.amount, x.currency), href: '/payments',
    })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);

  return (
    <View>
      {desktop ? <StatCards totals={totals} active={active} /> : <View className="mb-3 rounded-2xl border border-line bg-surface p-5">
        <Text className="text-[13px] text-muted">{totals.length ? 'Your balances' : 'Overall'}</Text>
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

      {recent.length > 0 && (
        <View className="mb-5">
          <Text className="mb-2 mt-3 text-[13px] font-medium text-muted">Recent</Text>
          <Card className="py-1">
            {recent.map((r, i) => (
              <Pressable key={r.id} onPress={() => router.push(r.href as never)} accessibilityRole="button" className={`min-h-12 flex-row items-center py-2 ${i ? 'border-t border-line' : ''}`}>
                <Icon name={r.icon} size={16} />
                <View className="ml-3 flex-1">
                  <Text className="text-sm text-ink" numberOfLines={1}>{r.title}</Text>
                  <Text className="text-xs text-muted" numberOfLines={1}>{r.sub} · {relDate(r.date)}</Text>
                </View>
                <Text className="ml-2 text-sm font-medium text-ink">{r.amount}</Text>
              </Pressable>
            ))}
          </Card>
        </View>
      )}
    </View>
  );
}
