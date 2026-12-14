import { View } from 'react-native';
import { useStore, useMe } from '@/store';
import { canRespond, statusOf } from '@/core/settlements/settlements';
import { formatMoney } from '@/core/money/currency';
import { Text } from './Text';
import { Icon } from './icons';
import { Avatar, Button, confirm } from './ui';
import type { Settlement, SettlementStatus } from '@/core/types';
import { toast } from '@/shared/components/Toast';

const CHIP: Record<SettlementStatus, { label: string; icon: string; color: string; fg: string }> = {
  pending: { label: 'Pending', icon: 'time', color: '#447acb', fg: 'text-brand' },
  confirmed: { label: 'Confirmed', icon: 'checkmark-circle', color: '#68b889', fg: 'text-owed' },
  rejected: { label: 'Rejected', icon: 'close-circle', color: '#e47a73', fg: 'text-owe' },
};

/** Payment status as a filled icon and coloured word (no badge): the icon carries it without colour. */
export function StatusChip({ status }: { status: SettlementStatus }) {
  const c = CHIP[status];
  return (
    <View className="flex-row items-center self-start">
      <Icon name={c.icon} filled size={14} color={c.color} />
      <Text className={`ml-1 text-[13px] font-medium ${c.fg}`}>{c.label}</Text>
    </View>
  );
}

/** The recipient's Confirm received / Reject, after asking. Shared with the desktop payment tables. */
export async function answerSettlement(s: Settlement, payer: string, accept: boolean, respondSettlement: (id: string, accept: boolean) => void) {
  const money = formatMoney(s.amount, s.currency);
  const ok = await confirm(accept ? 'Confirm payment?' : 'Reject payment?', accept
    ? `Confirm you received ${money} from ${payer}. Balances update once confirmed.`
    : `Say you did not receive ${money} from ${payer}. Their balance stays as it is.`);
  if (!ok) return;
  try {
    respondSettlement(s.id, accept);
    toast(accept ? 'Payment confirmed' : 'Payment rejected');
  } catch (e: any) {
    toast('Couldn’t update the payment', 'error', e?.message ?? String(e));
  }
}

/** One payment: who paid whom, amount, currency, date, status and note; Confirm / Reject for its recipient. */
export function SettlementCard({ s, showGroup = true }: { s: Settlement; showGroup?: boolean }) {
  const me = useMe();
  const users = useStore((x) => x.users);
  const groups = useStore((x) => x.groups);
  const respondSettlement = useStore((x) => x.respondSettlement);
  const user = (id: string) => users.find((u) => u.id === id);
  const nm = (id: string, start: boolean) => (id === me ? (start ? 'You' : 'you') : user(id)?.name ?? 'Someone');
  const status = statusOf(s);
  const when = new Date(s.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const where = s.groupId ? groups.find((g) => g.id === s.groupId)?.name ?? 'Group' : 'Non-group';

  const answer = (accept: boolean) => answerSettlement(s, nm(s.fromId, true), accept, respondSettlement);

  return (
    <View className="mb-2 rounded-xl bg-surface p-3">
      <View className="flex-row items-center">
        <Avatar user={user(s.fromId)} size={28} />
        <View className="mx-1"><Icon name="arrow-forward" size={12} /></View>
        <Avatar user={user(s.toId)} size={28} />
        <View className="ml-3 flex-1">
          <Text className="text-[15px] font-medium text-ink" numberOfLines={2}>
            {nm(s.fromId, true)} {status === 'pending' ? (s.fromId === me ? 'say you paid' : 'says they paid') : 'paid'} {nm(s.toId, false)}
          </Text>
          <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>{when}, {s.method}{showGroup ? `, ${where}` : ''}</Text>
        </View>
        <View className="ml-2 items-end">
          <Text className="text-sm font-semibold text-ink">{formatMoney(s.amount, s.currency)}</Text>
          <Text className="text-[12px] text-muted">{s.currency}</Text>
        </View>
      </View>
      <View className="ml-[88px] mt-2">
        <StatusChip status={status} />
        {!!s.note && <Text className="mt-1.5 text-[14px] text-muted">“{s.note}”</Text>}
        {status === 'pending' && s.toId !== me && <Text className="mt-1.5 text-[13px] text-muted">Waiting for {nm(s.toId, true)} to confirm. It doesn’t change balances until then.</Text>}
      </View>
      {canRespond(me, s) && (
        <View className="mt-3 flex-row gap-2">
          <View className="flex-1"><Button small title="Confirm received" onPress={() => answer(true)} /></View>
          <View className="flex-1"><Button small variant="danger" title="Reject" onPress={() => answer(false)} /></View>
        </View>
      )}
    </View>
  );
}
