import { useState } from 'react';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useStore, useMe } from '@/store';
import { statusOf } from '@/core/settlements/settlements';
import { Text } from '@/shared/components/Text';
import { SettlementCard } from '@/shared/components/SettlementCard';
import { Empty, SectionTitle, Segmented } from '@/shared/components/ui';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { LedgerTable } from '@/shared/components/DesktopViews';

type Filter = 'all' | 'confirmed' | 'rejected';

/** Pending payments (yours to confirm, and ones waiting on others) and the full payment history. */
export default function PaymentsScreen() {
  const me = useMe();
  const { settlements, session } = useStore();
  const [filter, setFilter] = useState<Filter>('all');
  const desktop = useDesktop();
  const sorted = [...settlements].sort((a, b) => b.date.localeCompare(a.date));
  const pending = sorted.filter((s) => statusOf(s) === 'pending');
  const toConfirm = pending.filter((s) => s.toId === me);
  const waiting = pending.filter((s) => s.toId !== me);
  const history = sorted.filter((s) => statusOf(s) !== 'pending' && (filter === 'all' || statusOf(s) === filter));

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-24">
      {!settlements.length && <Empty icon="cash" title="Payments land here" body="When you or a friend settle up, you’ll see it here, ready to confirm" action={{ label: 'Settle up', onPress: () => router.push('/settle') }} />}
      {toConfirm.length > 0 && (
        <>
          <SectionTitle>Needs your confirmation ({toConfirm.length})</SectionTitle>
          {toConfirm.map((s) => <SettlementCard key={s.id} s={s} />)}
        </>
      )}
      {waiting.length > 0 && (
        <>
          <SectionTitle>Waiting for confirmation ({waiting.length})</SectionTitle>
          {waiting.map((s) => <SettlementCard key={s.id} s={s} />)}
          {session?.mode === 'demo' && <Text className="mb-2 text-[13px] text-muted">Demo workspace: the other people aren’t real accounts, so these stay pending.</Text>}
        </>
      )}
      {settlements.length > pending.length && (
        <>
          <SectionTitle>History</SectionTitle>
          <View className="mb-3"><Segmented<Filter> value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'confirmed', label: 'Confirmed' }, { value: 'rejected', label: 'Rejected' }]} /></View>
          {desktop ? (
            <LedgerTable label="Payment history" showGroup items={history.map((s) => ({ kind: 's' as const, s }))} empty={<Text className="px-3 text-sm text-muted">{filter === 'rejected' ? 'Nothing has been rejected. Good news.' : 'Confirmed payments will show up here'}</Text>} />
          ) : (
            <>
              {history.map((s) => <SettlementCard key={s.id} s={s} />)}
              {!history.length && <Empty inline icon={filter === 'rejected' ? 'close-circle' : 'checkmark-circle'} title={filter === 'rejected' ? 'Nothing rejected' : 'Nothing confirmed yet'} body={filter === 'rejected' ? 'Every payment so far has gone through. Good news.' : 'Once someone confirms a payment, it shows up here'} />}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}
