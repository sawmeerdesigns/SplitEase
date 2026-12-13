import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { formatMoney } from '@/core/money/currency';
import type { SharedPerson } from '@/core/sharing/balanceShare';
import { fetchBalanceShare, type PublicBalanceShare } from '@/infrastructure/supabase/repositories/balanceShare.repo';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { Empty, Input, relDate } from '@/shared/components/ui';

const TITLE = 'Balances';

/**
 * The public page behind a balance link (/b/<token>): read-only, no account needed. Who pays whom first,
 * then the sharer's payment QR, then everyone's own breakdown (what they had, item by item). One column,
 * phone width on a phone, a centred readable column on a computer.
 */
export default function BalanceShareScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [s, setS] = useState<PublicBalanceShare | null | undefined>(undefined);
  const [q, setQ] = useState('');
  useEffect(() => {
    let live = true;
    fetchBalanceShare(token ?? '').then((r) => live && setS(r), () => live && setS(null));
    return () => { live = false; };
  }, [token]);

  if (s === undefined) return <View className="flex-1 bg-canvas"><Stack.Screen options={{ title: TITLE }} /></View>;
  if (!s) return (
    <View className="flex-1 justify-center bg-canvas">
      <Stack.Screen options={{ title: TITLE }} />
      <Empty icon="link" title="This link was turned off" body="Ask whoever sent it for a new one" />
    </View>
  );

  const money = (v: number) => formatMoney(v, s.currency);
  const payees = [...new Set(s.transfers.map((t) => t.to))];
  const needle = q.trim().toLowerCase();
  const people = s.people.filter((p) => !needle || p.name.toLowerCase().includes(needle));
  const updated = new Date(s.updated_at);

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-[720px] gap-3 p-4 pb-16">
      <Stack.Screen options={{ title: TITLE }} />
      <View className="px-1 pb-1 pt-2">
        <Text className="text-[26px] font-semibold tracking-tight text-ink">{s.title}</Text>
        <Text className="mt-1 text-sm text-muted">
          Shared by {s.sharer}, updated {relDate(s.updated_at).toLowerCase()} at {updated.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        </Text>
      </View>

      {/* Who pays whom: the answer most people open the link for */}
      <View className="rounded-2xl bg-surface p-4">
        <Text className="mb-2 text-[13px] text-muted">Who pays whom</Text>
        {s.transfers.length ? s.transfers.map((t, i) => (
          <View key={i} className="min-h-11 flex-row items-center gap-2 py-1">
            <Text className="flex-1 text-[15px] text-ink" numberOfLines={2}>
              {t.from} <Text className="text-muted">pays</Text> {t.to}
            </Text>
            <Text className="text-[15px] font-semibold tabular-nums text-owe">{money(t.amount)}</Text>
          </View>
        )) : <Text className="text-[15px] text-owed">Everyone is settled up</Text>}
        {s.kind === 'friend' && s.groups.length > 0 && (
          <Text className="mt-2 text-xs text-muted">
            Includes {s.groups.map((g) => `${g.name} (${formatMoney(Math.abs(g.amount), g.currency)})`).join(', ')}
          </Text>
        )}
      </View>

      {/* One QR per person who paid: everyone else pays them directly. Side by side on wide screens */}
      {payees.length > 0 && <View className="flex-row flex-wrap gap-3">
      {payees.map((name) => {
        const qr = s.qr?.[name];
        return (
          <View key={name} className="w-full items-center rounded-2xl bg-surface p-5 md:w-auto md:min-w-[300px] md:flex-1">
            <Text className="text-[17px] font-semibold text-ink">Pay {name}</Text>
            {qr ? (
              <>
                <View className="mt-4 rounded-2xl bg-white p-3">
                  <Image source={{ uri: qr.image }} style={{ width: 220, height: 220 }} resizeMode="contain" accessibilityLabel={`${name}'s payment QR`} />
                </View>
                {!!qr.provider && <Text className="mt-3 text-[15px] font-medium text-ink">{qr.provider}</Text>}
                {!!qr.name && qr.name !== name && <Text className="mt-0.5 text-sm text-muted">{qr.name}</Text>}
                <Text className="mt-3 text-center text-xs text-muted">Scan it with your payment app, then let {name} know</Text>
              </>
            ) : (
              <Text className="mt-2 text-center text-sm text-muted">No payment QR yet. Ask {name} how they’d like to be paid</Text>
            )}
          </View>
        );
      })}
      </View>}

      <View className="mt-3 flex-row items-end justify-between px-1">
        <Text className="text-[17px] font-semibold text-ink">{s.kind === 'group' ? 'Everyone' : 'Each of you'}</Text>
        <Text className="text-xs text-muted">{s.people.length} people</Text>
      </View>
      {s.people.length > 6 && (
        <View className="h-12 flex-row items-center rounded-xl bg-surface pl-3.5">
          <Icon name="search" size={16} />
          <Input value={q} onChangeText={setQ} placeholder="Find your name" autoCapitalize="words" accessibilityLabel="Find your name" className="ml-2 h-full flex-1 text-[16px] text-ink" />
        </View>
      )}
      {people.map((p, i) => <PersonCard key={`${p.name}-${i}`} p={p} money={money} open={s.people.length <= 2} />)}
      {!people.length && <Text className="py-6 text-center text-sm text-muted">Nobody called “{q.trim()}”</Text>}

      <Text className="mt-4 text-center text-xs text-muted">Shared from fracX</Text>
    </ScrollView>
  );
}

function PersonCard({ p, money, open: initiallyOpen }: { p: SharedPerson; money: (v: number) => string; open: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const status = p.net > 0 ? { text: `Gets back ${money(p.net)}`, cls: 'text-owed' } : p.net < 0 ? { text: `Owes ${money(-p.net)}`, cls: 'text-owe' } : { text: 'Settled up', cls: 'text-muted' };
  const had = p.had.reduce((a, e) => a + e.amount, 0);
  return (
    <View className="rounded-2xl bg-surface">
      <Pressable className="min-h-16 flex-row items-center rounded-2xl px-4 py-3 active:bg-surface-2" disabled={!p.had.length} onPress={() => setOpen(!open)}
        accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View className="flex-1">
          <Text className="text-[15px] font-semibold text-ink" numberOfLines={1}>{p.name}</Text>
          <Text className={`mt-0.5 text-sm font-medium tabular-nums ${status.cls}`}>{status.text}</Text>
        </View>
        {p.had.length > 0 && (
          <View className="flex-row items-center gap-1">
            <Text className="text-xs text-muted">Had {money(had)}</Text>
            <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Icon name="chevron-down" size={18} /></View>
          </View>
        )}
      </Pressable>
      {open && (
        <View className="gap-3 px-4 pb-4">
          {p.had.map((e, k) => (
            <View key={k}>
              <View className="flex-row items-baseline justify-between gap-3">
                <Text className="flex-1 text-sm font-medium text-ink" numberOfLines={1}>{e.title}</Text>
                <Text className="text-sm font-medium tabular-nums text-ink">{money(e.amount)}</Text>
              </View>
              <Text className="text-xs text-muted">{e.date}</Text>
              {e.items.map((it, j) => (
                <View key={j} className="mt-1 flex-row items-baseline justify-between gap-3 pl-3">
                  <Text className="flex-1 text-[13px] text-muted" numberOfLines={1}>{it.name}{it.portions ? `, ${it.portions}` : ''}</Text>
                  <Text className="text-[13px] tabular-nums text-muted">{money(it.amount)}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
