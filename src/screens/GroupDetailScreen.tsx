import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useStore, useMe } from '../store';
import { groupBalances, groupData, groupTransfers } from '../utils/balances';
import { CATEGORIES } from '../utils/categories';
import { formatMoney } from '../utils/currency';
import { Text } from '../components/Text';
import { CategoryTile, GroupTile, Icon } from '../components/icons';
import { Avatar, AvatarStack, Button, Card, DateStamp, Empty, SectionTitle, Segmented, Toggle, relDate } from '../components/ui';
import { RankList } from '../components/Charts';
import type { Category, Expense, Settlement } from '../types';

type Tab = 'expenses' | 'balances' | 'charts';

export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { groups, users, expenses, settlements, updateGroup } = useStore();
  const [tab, setTab] = useState<Tab>('expenses');
  const g = groups.find((x) => x.id === id);
  if (!g) return <Empty icon="people" title="This group isn’t on this device" body="It may have been removed, or hasn’t synced yet" action={{ label: 'Back to groups', onPress: () => router.replace('/') }} />;

  const data = { expenses, settlements };
  const bal = groupBalances(data, g.id);
  const transfers = groupTransfers(data, g);
  const { expenses: gx, settlements: gs } = groupData(data, g.id);
  const user = (uid: string) => users.find((u) => u.id === uid);
  const first = (uid: string) => (uid === me ? 'You' : user(uid)?.name.split(' ')[0] ?? '?');
  const money = (v: number) => formatMoney(v, g.currency);
  const addExpense = () => router.push({ pathname: '/expense/add', params: { groupId: g.id } });
  const mine = bal[me] ?? 0;

  const feed = [...gx.map((e) => ({ kind: 'e' as const, date: e.date, e })), ...gs.map((s) => ({ kind: 's' as const, date: s.date, s }))]
    .sort((a, b) => b.date.localeCompare(a.date));

  const byCat: Partial<Record<Category, number>> = {};
  gx.forEach((e) => (byCat[e.category] = (byCat[e.category] ?? 0) + e.amount));
  const paidBy = g.memberIds.map((m) => ({
    label: first(m), color: user(m)?.color,
    value: gx.reduce((a, e) => a + (e.payers.find((p) => p.userId === m)?.amount ?? 0), 0),
  }));
  const total = gx.reduce((a, e) => a + e.amount, 0);

  return (
    <>
      <Stack.Screen options={{ title: g.name }} />
      <ScrollView className="flex-1 bg-canvas" contentContainerClassName="pb-28">
        {/* Header: who's in it, your position (the one big figure), and the one primary action */}
        <View className="mx-4 mt-2 rounded-2xl border border-line bg-surface p-5">
          <View className="flex-row items-center">
            <GroupTile group={g} size={44} />
            <View className="ml-3 flex-1">
              <Text className="text-[17px] font-semibold text-ink" numberOfLines={1}>{g.name}</Text>
              <Text className="mt-0.5 text-[13px] text-muted">{g.memberIds.length} members · {g.currency}</Text>
            </View>
            <AvatarStack users={g.memberIds.map(user)} size={24} max={4} />
          </View>
          <Text className="mt-5 text-[13px] text-muted">{mine === 0 ? 'Your balance' : mine > 0 ? 'You are owed' : 'You owe'}</Text>
          <Text className={`mt-1 text-[28px] font-semibold tracking-tight ${mine > 0 ? 'text-owed' : mine < 0 ? 'text-owe' : 'text-ink'}`}>
            {mine === 0 ? 'Settled up' : money(Math.abs(mine))}
          </Text>
          <Text className="mt-0.5 text-xs text-muted">Group spend {money(total)}</Text>
          <View className="mt-5 flex-row gap-2">
            <View className="flex-1">
              {transfers.length ? (
                <Button title="Settle up" onPress={() => router.push({ pathname: '/settle', params: { groupId: g.id } })} />
              ) : (
                <Button icon="add" title="Add expense" onPress={addExpense} />
              )}
            </View>
            {transfers.length > 0 && <View className="flex-1"><Button variant="secondary" icon="add" title="Expense" onPress={addExpense} /></View>}
          </View>
        </View>

        {/* Balances carousel: one fixed card width, figures centred */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4 py-4">
          {g.memberIds.map((m) => {
            const v = bal[m] ?? 0;
            return (
              <View key={m} className="w-36 items-center rounded-2xl border border-line bg-surface px-3 py-4">
                <Avatar user={user(m)} size={40} />
                <Text className="mt-2 text-sm font-medium text-ink" numberOfLines={1}>{first(m)}</Text>
                <Text className="mt-1 text-xs text-muted">{v === 0 ? 'settled' : v > 0 ? 'gets back' : 'owes'}</Text>
                {v !== 0 && <Text className={`text-[13px] font-semibold ${v > 0 ? 'text-owed' : 'text-owe'}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{money(Math.abs(v))}</Text>}
              </View>
            );
          })}
        </ScrollView>

        <View className="px-4">
          <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'expenses', label: 'Expenses' }, { value: 'balances', label: 'Balances' }, { value: 'charts', label: 'Charts' }]} />

          {tab === 'expenses' && (
            <View className="mt-4">
              {feed.length === 0 && (
                <Empty icon="receipt" title="Expenses in this group will show here" body="Each one updates everyone’s balance straight away" action={{ label: 'Add the first expense', onPress: addExpense }} />
              )}
              {feed.map((f) => (f.kind === 'e' ? <ExpenseRow key={f.e.id} e={f.e} me={me} first={first} /> : <SettlementRow key={f.s.id} s={f.s} first={first} money={money} />))}
            </View>
          )}

          {tab === 'balances' && (
            <View className="mt-4">
              <Card className="mb-4 flex-row items-center">
                <View className="flex-1 pr-3">
                  <Text className="text-[15px] font-medium text-ink">Simplify debts</Text>
                  <Text className="mt-0.5 text-[13px] leading-[18px] text-muted">Fewer payments, same totals</Text>
                </View>
                <Toggle value={g.simplifyDebts} onValueChange={(v) => updateGroup(g.id, { simplifyDebts: v })} accessibilityLabel="Simplify debts" />
              </Card>
              {transfers.length === 0 && (
                <Empty icon="checkmark-circle" title="Nobody owes anything here" body="Payments needed to settle the group will show here after the next expense" action={{ label: 'Add an expense', onPress: addExpense }} />
              )}
              {transfers.map((t, i) => (
                <Card key={i} className="mb-2 flex-row items-center p-3" onPress={() => router.push({ pathname: '/settle', params: { groupId: g.id, from: t.from, to: t.to } })}>
                  <Avatar user={user(t.from)} size={32} />
                  <Text className="mx-3 flex-1 text-sm text-ink">
                    <Text className="font-medium">{first(t.from)}</Text> {t.from === me ? 'owe' : 'owes'} <Text className="font-medium">{t.to === me ? 'you' : first(t.to)}</Text>
                  </Text>
                  <Text className={`text-sm font-semibold ${t.to === me ? 'text-owed' : t.from === me ? 'text-owe' : 'text-ink'}`}>{money(t.amount)}</Text>
                  <View className="ml-2"><Icon name="chevron-forward" size={16} /></View>
                </Card>
              ))}
              {transfers.length > 0 && <Text className="mt-2 text-xs text-muted">{transfers.length} payment{transfers.length === 1 ? ' settles' : 's settle'} the group. Tap one to record it.</Text>}
            </View>
          )}

          {tab === 'charts' && (
            <View className="mt-2">
              <SectionTitle>Spending by category</SectionTitle>
              <Card>
                <RankList currency={g.currency} empty="Spending by category will show here once the group has expenses" data={(Object.keys(byCat) as Category[]).map((c) => ({ label: CATEGORIES[c].label, icon: CATEGORIES[c].icon, value: byCat[c]! }))} />
              </Card>
              <SectionTitle>Who paid</SectionTitle>
              <Card><RankList currency={g.currency} empty="What each member paid will show here" data={paidBy} /></Card>
            </View>
          )}
        </View>
      </ScrollView>
    </>
  );
}

function ExpenseRow({ e, me, first }: { e: Expense; me: string; first: (id: string) => string }) {
  const paid = e.payers.find((p) => p.userId === me)?.amount ?? 0;
  const owes = e.splits.find((s) => s.userId === me)?.amount ?? 0;
  const net = paid - owes;
  const involved = paid > 0 || owes > 0;
  return (
    <Card className="mb-2 flex-row items-center p-3" onPress={() => router.push(`/expense/${e.id}`)}>
      <DateStamp d={new Date(e.date)} />
      <CategoryTile category={e.category} />
      <View className="ml-3 flex-1">
        <View className="flex-row items-center">
          <Text className="shrink text-[15px] font-medium text-ink" numberOfLines={1}>{e.description}</Text>
          {e.recurring !== 'none' && <View className="ml-1.5"><Icon name="repeat" size={14} /></View>}
        </View>
        {/* Only the name truncates; the amount always shows in full */}
        <View className="mt-0.5 flex-row">
          <Text className="shrink text-xs text-muted" numberOfLines={1}>{e.payers.length > 1 ? `${e.payers.length} people paid` : `${first(e.payers[0]?.userId)} paid`}</Text>
          <Text className="ml-1 shrink-0 text-xs text-muted">
            {formatMoney(e.amount, e.currency)}
            {e.originalCurrency !== e.currency ? ` (${formatMoney(e.originalAmount, e.originalCurrency)})` : ''}
          </Text>
        </View>
      </View>
      <View className="ml-2 min-w-20 items-end">
        <Text className={`text-[11px] ${net > 0 ? 'text-owed' : net < 0 ? 'text-owe' : 'text-muted'}`}>{net > 0 ? 'you lent' : net < 0 ? 'you borrowed' : involved ? 'no balance' : 'not involved'}</Text>
        {net !== 0 && <Text className={`text-sm font-semibold ${net > 0 ? 'text-owed' : 'text-owe'}`}>{formatMoney(Math.abs(net), e.currency)}</Text>}
      </View>
    </Card>
  );
}

function SettlementRow({ s, first, money }: { s: Settlement; first: (id: string) => string; money: (v: number) => string }) {
  return (
    <View className="mb-2 flex-row items-center rounded-2xl border border-line p-3">
      <DateStamp d={new Date(s.date)} />
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-owed/10"><Icon name="cash" color="#22c55e" /></View>
      <View className="ml-3 flex-1">
        <Text className="text-[15px] font-medium text-ink">{first(s.fromId)} paid {first(s.toId) === 'You' ? 'you' : first(s.toId)}</Text>
        <Text className="mt-0.5 text-xs text-muted">{s.method} · {relDate(s.date)}</Text>
      </View>
      <Text className="text-sm font-semibold text-ink">{money(s.amount)}</Text>
    </View>
  );
}
