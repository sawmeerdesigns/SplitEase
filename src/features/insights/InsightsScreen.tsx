import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useStore, useMe, useFirstLoad } from '@/store';
import { currenciesIn, insightsFor } from '@/core/insights/insightsCalculator';
import { CATEGORIES } from '@/core/categories/categories';
import { formatMoney, symbolOf } from '@/core/money/currency';
import { Text } from '@/shared/components/Text';
import { FirstLoad, RowsSkeleton } from '@/shared/components/Skeleton';
import { Button, Card, Empty, Pill, SectionTitle, Toggle } from '@/shared/components/ui';
import { BarChart, RankList } from '@/shared/components/charts/Charts';
import { SettlementCard } from '@/shared/components/SettlementCard';
import type { Category, Currency } from '@/core/types';

/**
 * Spending and balances, one currency at a time. Other currencies are only added in when the person
 * turns on conversion, and then every figure says it uses reference rates.
 */
export default function InsightsScreen() {
  const me = useMe();
  const loading = useFirstLoad();
  const { expenses, settlements, groups, users, defaultCurrency } = useStore();
  const currencies = currenciesIn({ expenses, settlements });
  const [picked, setPicked] = useState<Currency | null>(null);
  const [convert, setConvert] = useState(false);
  const [allPayments, setAllPayments] = useState(false);

  if (loading) return <FirstLoad state={loading} skeleton={<RowsSkeleton rows={4} />} what="Your insights" />;
  if (!currencies.length) {
    return (
      <View className="flex-1 bg-canvas">
        <Empty icon="pie-chart" title="Your spending insights will show here" body="Totals, categories, months, groups and balances, once you add your first expense" action={{ label: 'Add an expense', onPress: () => router.push('/expense/add') }} />
      </View>
    );
  }

  const cur = convert ? defaultCurrency : picked && currencies.includes(picked) ? picked : currencies.includes(defaultCurrency) ? defaultCurrency : currencies[0];
  const r = insightsFor({ expenses, settlements, groups }, me, cur, { convert });
  const money = (v: number) => formatMoney(v, cur);
  const name = (id: string) => (id === me ? 'You' : users.find((u) => u.id === id)?.name ?? 'Someone');
  const months = r.monthly.map((m) => ({ label: new Date(m.year, m.month, 1).toLocaleDateString(undefined, { month: 'short' }), value: m.value }));
  const note = convert ? `All currencies converted to ${cur} at reference rates` : `Only amounts recorded in ${cur}`;
  const history = allPayments ? r.settlements : r.settlements.slice(0, 5);

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-32">
      {!convert && currencies.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {currencies.map((c) => <Pill key={c} label={`${symbolOf(c)} ${c}`} active={cur === c} onPress={() => setPicked(c)} />)}
        </ScrollView>
      )}
      {currencies.length > 1 && (
        <Card className="mt-3 flex-row items-center p-3">
          <View className="flex-1 pr-3">
            <Text className="text-sm font-medium text-ink">Combine into {defaultCurrency}</Text>
            <Text className="mt-0.5 text-xs text-muted">Converts other currencies at reference rates, not live rates</Text>
          </View>
          <Toggle value={convert} onValueChange={setConvert} accessibilityLabel={`Combine all currencies into ${defaultCurrency}`} />
        </Card>
      )}

      <SectionTitle>Total spending</SectionTitle>
      <Card>
        <Text className="text-[13px] text-muted">Your share</Text>
        <Text className="mt-1 text-[28px] font-semibold tracking-tight text-ink">{money(r.yourShare)}</Text>
        <Text className="mt-0.5 text-xs text-muted">You paid {money(r.youPaid)} · {note}</Text>
      </Card>

      <SectionTitle>Outstanding</SectionTitle>
      <View className="flex-row gap-3">
        <Card className="flex-1">
          <Text className="text-[13px] text-muted">Owed to you</Text>
          <Text className="mt-1 text-[17px] font-semibold text-owed">{money(r.owedToYou)}</Text>
        </Card>
        <Card className="flex-1">
          <Text className="text-[13px] text-muted">You owe</Text>
          <Text className="mt-1 text-[17px] font-semibold text-owe">{money(r.youOwe)}</Text>
        </Card>
      </View>

      <SectionTitle>Monthly, your share</SectionTitle>
      <Card><BarChart data={months} /></Card>

      <SectionTitle>By category, your share</SectionTitle>
      <Card>
        <RankList currency={cur} empty="Your share by category will show here"
          data={(Object.keys(r.byCategory) as Category[]).map((c) => ({ label: CATEGORIES[c].label, icon: CATEGORIES[c].icon, value: r.byCategory[c]! }))} />
      </Card>

      <SectionTitle>By group, total spent</SectionTitle>
      <Card>
        <RankList currency={cur} empty="Group totals will show here"
          data={r.byGroup.map((g) => ({ label: g.groupId ? groups.find((x) => x.id === g.groupId)?.name ?? 'Group' : 'Non-group', value: g.value }))} />
      </Card>

      <SectionTitle>By person, their share</SectionTitle>
      <Card>
        <RankList currency={cur} empty="Each person’s share will show here"
          data={r.byPerson.map((p) => ({ label: name(p.userId), color: users.find((u) => u.id === p.userId)?.color, value: p.value }))} />
      </Card>

      <SectionTitle right={r.settlements.length > 5 ? <Button small variant="ghost" title={allPayments ? 'Show fewer' : `Show all ${r.settlements.length}`} onPress={() => setAllPayments(!allPayments)} /> : undefined}>
        Settlement history
      </SectionTitle>
      {history.length === 0 && <Text className="text-sm text-muted">Payments in {cur} will show here</Text>}
      {history.map((s) => <SettlementCard key={s.id} s={s} />)}
    </ScrollView>
  );
}
