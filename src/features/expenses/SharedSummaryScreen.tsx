import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { formatMoney } from '@/core/money/currency';
import type { SharedSummary } from '@/core/sharing/expenseSummary';
import { fetchSharedSummary } from '@/infrastructure/supabase/repositories/share.repo';
import { Text } from '@/shared/components/Text';
import { Empty } from '@/shared/components/ui';

/** The public page behind a share link: read-only, works without an account. */
export default function SharedSummaryScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [s, setS] = useState<SharedSummary | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    fetchSharedSummary(token ?? '').then((r) => live && setS(r), () => live && setS(null));
    return () => { live = false; };
  }, [token]);

  if (s === undefined) {
    // Same shape as the card below, so nothing jumps when it arrives
    return (
      <View className="mx-auto w-full max-w-md flex-1 bg-canvas p-4" accessibilityLabel="Loading" accessibilityRole="progressbar">
        <Stack.Screen options={{ title: 'Shared expense' }} />
        <View className="rounded-xl bg-surface p-5">
          <View className="h-3 w-48 rounded-md bg-surface-2" />
          <View className="mt-3 h-5 w-40 rounded-md bg-surface-2" />
          <View className="mt-3 h-9 w-36 rounded-md bg-surface-2" />
          <View className="mt-4 h-3 w-32 rounded-md bg-surface-2" />
          {[0, 1, 2].map((i) => <View key={i} className="mt-4 flex-row justify-between"><View className="h-4 w-24 rounded-md bg-surface-2" /><View className="h-4 w-16 rounded-md bg-surface-2" /></View>)}
        </View>
      </View>
    );
  }
  if (!s) return <View className="flex-1 justify-center bg-canvas"><Stack.Screen options={{ title: 'Shared expense' }} /><Empty icon="link" title="This link doesn’t work" body="It may have been removed, or the expense was deleted" /></View>;
  const money = (v: number) => formatMoney(v, s.currency);
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-md p-4 pb-16">
      <Stack.Screen options={{ title: 'Shared expense' }} />
      <View className="rounded-xl bg-surface p-5">
        <Text className="text-[14px] text-muted">{s.category}, {s.group ?? 'Non-group expense'}, {s.date}</Text>
        <Text className="mt-1 text-[20px] font-semibold text-ink">{s.title}</Text>
        <Text className="mt-1 text-[32px] font-semibold tracking-tight text-ink">{money(s.amount)}</Text>
        <Text className="mt-2 text-sm text-muted">Paid by <Text className="text-ink">{s.paidBy.map((p) => p.name).join(', ')}</Text></Text>
        <View className="mt-5">
          {s.shares.map((x, i) => (
            <View key={i} className="flex-row justify-between py-1">
              <Text className="text-[15px] text-ink">{x.name}</Text>
              <Text className="text-right text-[15px] text-ink">{money(x.amount)}</Text>
            </View>
          ))}
        </View>
        <View className="mt-4">
          {s.owes.map((t, i) => <Text key={i} className="py-0.5 text-sm text-muted">{t.from} owes {t.to} <Text className="font-semibold text-owe">{money(t.amount)}</Text></Text>)}
          <Text className={`mt-2 text-sm font-medium ${s.settled ? 'text-owed' : 'text-brand'}`}>{s.settled ? 'Settled up' : 'Not settled yet'}</Text>
        </View>
      </View>
      <Text className="mt-4 text-center text-[13px] text-muted">Shared from fracX</Text>
    </ScrollView>
  );
}
