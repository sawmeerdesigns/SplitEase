import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useStore, useMe } from '@/store';
import { groupBalances, groupData, groupTransfers } from '@/core/balances/balances';
import { CATEGORIES } from '@/core/categories/categories';
import { formatMoney } from '@/core/money/currency';
import { Text } from '@/shared/components/Text';
import { CategoryTile, GroupTile, Icon } from '@/shared/components/icons';
import { Avatar, AvatarStack, Banner, Button, Card, DateStamp, Empty, Pill, SectionTitle, Segmented, Toggle, confirm, Row } from '@/shared/components/ui';
import { RollingNumber } from '@/shared/components/RollingNumber';
import { RankList } from '@/shared/components/charts/Charts';
import type { Category, Expense, Group } from '@/core/types';
import { AddPersonByName } from '@/shared/components/AddPersonByName';
import { removeMemberRemote } from '@/infrastructure/supabase/repositories/groups.repo';
import { labelFor } from '@/core/people/people';
import { SettlementCard } from '@/shared/components/SettlementCard';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { ShareBalanceButton } from '@/features/balance-share';
import { LedgerTable } from '@/shared/components/DesktopViews';
import { pickPhoto } from './pickPhoto';
import { toast } from '@/shared/components/Toast';
import { haptics } from '@/infrastructure/haptics';

/** Saved here first; the next sync uploads it for the whole group (cloud), or it stays on this device (demo). */
const changePhoto = (groupId: string) =>
  pickPhoto()
    .then((uri) => { if (uri) { useStore.getState().updateGroup(groupId, { photo: uri }); toast('Group photo updated'); } })
    .catch((e) => toast('Couldn’t open your photos', 'error', e?.message ?? ''));

type Tab = 'expenses' | 'balances' | 'charts' | 'members';
const FEED_PAGE = 50;

export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { groups, users, expenses, settlements, updateGroup } = useStore();
  const [tab, setTab] = useState<Tab>('expenses');
  const [shown, setShown] = useState(FEED_PAGE); // long groups draw the newest entries first, more on request
  const desktop = useDesktop();
  const g = groups.find((x) => x.id === id);
  if (!g) return <Empty icon="people" title="We can’t find this group" body="It may have been deleted, or it hasn’t synced yet" action={{ label: 'Back to groups', onPress: () => router.replace('/') }} />;

  const data = { expenses, settlements };
  const hasExpenses = expenses.some((e) => e.groupId === g.id && !e.deletedAt);
  const bal = groupBalances(data, g.id);
  const transfers = groupTransfers(data, g);
  const { expenses: gx } = groupData(data, g.id);
  const gs = settlements.filter((s) => s.groupId === g.id); // feed shows pending and rejected too, with their status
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
        <View className="mx-4 mt-2 rounded-xl bg-surface p-5">
          <View className="flex-row items-center">
            <Pressable onPress={() => { haptics.tap(); changePhoto(g.id); }} className="active:opacity-80" accessibilityRole="button" accessibilityLabel={g.photo ? 'Change group photo' : 'Add group photo'}>
              <GroupTile group={g} size={64} tag={`group-${g.id}`} />
            </Pressable>
            <View className="ml-3 flex-1">
              <Text className="text-[17px] font-semibold text-ink" numberOfLines={1}>{g.name}</Text>
              <Text className="mt-0.5 text-[14px] text-muted">{g.memberIds.length} members, {g.currency}</Text>
            </View>
            <AvatarStack users={g.memberIds.map(user)} size={24} max={4} />
          </View>
          <Text className="mt-5 text-[14px] text-muted">{mine === 0 ? 'Your balance' : mine > 0 ? 'You are owed' : 'You owe'}</Text>
          <View className="mt-1">
            <RollingNumber size={34} value={mine === 0 ? 'Settled up' : money(Math.abs(mine))}
              className={`text-[28px] font-semibold tracking-tight ${mine > 0 ? 'text-owed' : mine < 0 ? 'text-owe' : 'text-ink'}`} />
          </View>
          <Text className="mt-0.5 text-[13px] text-muted">Group spend {money(total)}</Text>
          <View className="mt-5 flex-row gap-2">
            <View className="flex-1">
              {transfers.length ? (
                <Button title="Settle up" onPress={() => router.push({ pathname: '/settle', params: { groupId: g.id } })} />
              ) : (
                <Button icon="add" title="Add expense" onPress={addExpense} />
              )}
            </View>
            {transfers.length > 0 && <View className="flex-1"><Button variant="secondary" icon="add" title="Expense" onPress={addExpense} /></View>}
            {/* desktop has room for it in the same row */}
            {desktop && hasExpenses && <View className="flex-1"><ShareBalanceButton kind="group" subjectId={g.id} small={false} /></View>}
          </View>
          {!desktop && hasExpenses && <View className="mt-2"><ShareBalanceButton kind="group" subjectId={g.id} /></View>}
        </View>

        {/* Balances carousel: one fixed card width, figures centred */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4 py-4">
          {g.memberIds.map((m) => {
            const v = bal[m] ?? 0;
            return (
              <View key={m} className="w-36 items-center rounded-xl bg-surface px-3 py-4">
                <Avatar user={user(m)} size={40} />
                <Text className="mt-2 text-sm font-medium text-ink" numberOfLines={1}>{first(m)}</Text>
                <Text className="mt-1 text-[13px] text-muted">{v === 0 ? 'settled' : v > 0 ? 'gets back' : 'owes'}</Text>
                {v !== 0 && <Text className={`text-[14px] font-semibold ${v > 0 ? 'text-owed' : 'text-owe'}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{money(Math.abs(v))}</Text>}
              </View>
            );
          })}
        </ScrollView>

        <View className="px-4">
          <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'expenses', label: 'Expenses' }, { value: 'balances', label: 'Balances' }, { value: 'charts', label: 'Charts' }, { value: 'members', label: 'Members' }]} />

          {tab === 'expenses' && desktop && (
            <View className="mt-4">
              <LedgerTable
                label={`Expenses and payments in ${g.name}`}
                showGroup={false}
                title={`${feed.length} ${feed.length === 1 ? 'entry' : 'entries'}`}
                items={feed.map((f) => {
                  if (f.kind === 's') return { kind: 's' as const, s: f.s };
                  const paid = f.e.payers.find((p) => p.userId === me)?.amount ?? 0;
                  const owes = f.e.splits.find((x) => x.userId === me)?.amount ?? 0;
                  return { kind: 'e' as const, e: f.e, net: paid - owes, involved: paid > 0 || owes > 0 };
                })}
                empty={<Empty inline icon="receipt" title="No expenses yet" body="Add the first one and everyone’s balance updates instantly" action={{ label: 'Add the first expense', onPress: addExpense }} />}
              />
            </View>
          )}

          {tab === 'expenses' && !desktop && (
            <View className="mt-4">
              {feed.length === 0 && (
                <Empty inline icon="receipt" title="No expenses yet" body="Add the first one and everyone’s balance updates instantly" action={{ label: 'Add the first expense', onPress: addExpense }} />
              )}
              {feed.slice(0, shown).map((f, i) => <Row key={f.kind === 'e' ? f.e.id : f.s.id} index={i}>{f.kind === 'e' ? <ExpenseRow e={f.e} me={me} first={first} /> : <SettlementCard s={f.s} showGroup={false} />}</Row>)}
              {feed.length > shown && (
                <View className="mt-2"><Button variant="secondary" title={`Show ${Math.min(FEED_PAGE, feed.length - shown)} more`} onPress={() => setShown((n) => n + FEED_PAGE)} /></View>
              )}
            </View>
          )}

          {tab === 'balances' && (
            <View className="mt-4">
              <Card className="mb-4 flex-row items-center">
                <View className="flex-1 pr-3">
                  <Text className="text-[15px] font-medium text-ink">Simplify debts</Text>
                  <Text className="mt-0.5 text-[14px] leading-[18px] text-muted">Fewer payments, same totals</Text>
                </View>
                <Toggle value={g.simplifyDebts} onValueChange={(v) => updateGroup(g.id, { simplifyDebts: v })} accessibilityLabel="Simplify debts" />
              </Card>
              {transfers.length === 0 && (
                <Empty inline icon="checkmark-circle" title="You’re all square" body="Nobody owes anything in this group" action={{ label: 'Add an expense', onPress: addExpense }} />
              )}
              {transfers.map((t, i) => (
                <Row key={`${t.from}-${t.to}`} index={i}><Card className="mb-2 flex-row items-center p-3" onPress={() => router.push({ pathname: '/settle', params: { groupId: g.id, from: t.from, to: t.to } })}>
                  <Avatar user={user(t.from)} size={32} />
                  <Text className="mx-3 flex-1 text-sm text-ink">
                    <Text className="font-medium">{first(t.from)}</Text> {t.from === me ? 'owe' : 'owes'} <Text className="font-medium">{t.to === me ? 'you' : first(t.to)}</Text>
                  </Text>
                  <Text className={`text-sm font-semibold ${t.to === me ? 'text-owed' : t.from === me ? 'text-owe' : 'text-ink'}`}>{money(t.amount)}</Text>
                  <View className="ml-2"><Icon name="chevron-forward" size={16} /></View>
                </Card></Row>
              ))}
              {transfers.length > 0 && <Text className="mt-2 text-[13px] text-muted">{transfers.length} payment{transfers.length === 1 ? ' settles' : 's settle'} the group. Tap one to record it.</Text>}
            </View>
          )}

          {tab === 'members' && <Members group={g} balances={bal} />}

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
          <Text className="shrink text-[15px] font-medium text-ink" numberOfLines={2}>{e.description}</Text>
          {e.recurring !== 'none' && <View className="ml-1.5"><Icon name="repeat" size={14} /></View>}
        </View>
        {/* Only the name truncates; the amount always shows in full */}
        <View className="mt-0.5 flex-row">
          <Text className="shrink text-[13px] text-muted" numberOfLines={1}>{e.payers.length > 1 ? `${e.payers.length} people paid` : `${first(e.payers[0]?.userId)} paid`}</Text>
          <Text className="ml-1 shrink-0 text-[13px] text-muted">
            {formatMoney(e.amount, e.currency)}
            {e.originalCurrency !== e.currency ? ` (${formatMoney(e.originalAmount, e.originalCurrency)})` : ''}
          </Text>
        </View>
      </View>
      <View className="ml-2 min-w-20 items-end">
        <Text className={`text-[12px] ${net > 0 ? 'text-owed' : net < 0 ? 'text-owe' : 'text-muted'}`}>{net > 0 ? 'you lent' : net < 0 ? 'you borrowed' : involved ? 'no balance' : 'not involved'}</Text>
        {net !== 0 && <Text className={`text-sm font-semibold ${net > 0 ? 'text-owed' : 'text-owe'}`}>{formatMoney(Math.abs(net), e.currency)}</Text>}
      </View>
    </Card>
  );
}

/** Who's in the group; add people; the creator removes members once their balance here is zero. */
function Members({ group: g, balances }: { group: Group; balances: Record<string, number> }) {
  const me = useMe();
  const { users, expenses, session, hiddenFriendIds, addMembers, removeMember } = useStore();
  const [error, setError] = useState('');
  const canRemove = (g.createdBy ?? me) === me; // older local groups have no creator recorded: the server still checks
  const user = (id: string) => users.find((u) => u.id === id);
  const others = users.filter((u) => u.id !== me && !g.memberIds.includes(u.id) && !hiddenFriendIds.includes(u.id));

  const remove = async (id: string) => {
    setError('');
    const u = user(id);
    // Same rule as the server: future occurrences of a recurring expense would include someone outside the group.
    const recurring = expenses.find((e) => e.groupId === g.id && !e.deletedAt && e.recurring !== 'none' && [...e.payers, ...e.splits].some((p) => p.userId === id));
    if (recurring) return setError(`${u?.name ?? 'They'} ${u ? 'is' : 'are'} on the recurring expense "${recurring.description}". Delete it or take them out of it first.`);
    if (!(await confirm(`Remove ${u?.name ?? 'this member'}?`, `They leave "${g.name}". Their past expenses stay and can still be edited or deleted, and they are told they were removed.`))) return;
    // Optimistic: they leave the list now; if the server refuses, they come back with the reason
    const prev = { memberIds: g.memberIds, pendingMemberIds: g.pendingMemberIds };
    removeMember(g.id, id);
    toast(`${u?.name ?? 'Member'} removed`);
    if (session?.mode === 'cloud') {
      removeMemberRemote(g.id, id, !!u?.guest).catch(() => {
        useStore.getState().restoreMember(g.id, id, prev);
        toast(`${u?.name ?? 'They'} couldn’t be removed`, 'error', 'They’re back in the group. Check your connection and try again.');
      });
    }
  };

  const removePhoto = async () => {
    if (await confirm('Remove the group photo?', 'The group shows its icon instead, for everyone.')) { useStore.getState().updateGroup(g.id, { photo: null }); toast('Group photo removed'); }
  };

  return (
    <View className="mt-4">
      <Card className="py-1">
        {g.memberIds.map((id, i) => {
          const v = balances[id] ?? 0;
          return (
            <View key={id} className="min-h-14 flex-row items-center py-2">
              <Avatar user={user(id)} size={32} />
              <View className="ml-3 flex-1">
                <Text className="text-[15px] text-ink" numberOfLines={1}>{id === me ? 'You' : user(id)?.name ?? 'Someone'}{id === g.createdBy ? ', creator' : ''}</Text>
                <Text className={`text-[13px] ${v > 0 ? 'text-owed' : v < 0 ? 'text-owe' : 'text-muted'}`}>{v === 0 ? 'Settled up' : `${v > 0 ? 'gets back' : 'owes'} ${formatMoney(Math.abs(v), g.currency)}`}</Text>
              </View>
              {canRemove && id !== me && (
                v === 0
                  ? <Button small variant="danger" title="Remove" onPress={() => remove(id)} />
                  : <Text className="max-w-24 text-right text-[12px] text-muted">Settle up before removing</Text>
              )}
            </View>
          );
        })}
      </Card>
      {!!error && <Banner ok={false} text={error} />}

      <SectionTitle>Add people</SectionTitle>
      {others.length > 0 && (
        <View className="mb-3 flex-row flex-wrap gap-y-2">
          {others.map((u) => <Pill key={u.id} icon="add" label={labelFor(u, users, me)} onPress={() => addMembers(g.id, [u.id])} />)}
        </View>
      )}
      <AddPersonByName cta="Add to group" exclude={g.memberIds} onPick={(id) => addMembers(g.id, [id])} />

      <SectionTitle>Group photo</SectionTitle>
      <Card className="flex-row items-center">
        <GroupTile group={g} size={48} />
        <View className="ml-3 flex-1 flex-row flex-wrap gap-2">
          <Button small variant="secondary" icon="image" title={g.photo ? 'Change photo' : 'Add photo'} onPress={() => changePhoto(g.id)} />
          {!!g.photo && <Button small variant="ghost" title="Remove" onPress={removePhoto} />}
        </View>
      </Card>
      <Text className="mt-2 text-[13px] text-muted">
        {session?.mode === 'cloud' ? 'Everyone in the group sees it. A new photo uploads the next time you’re online.' : 'Demo: the photo stays on this device.'}
      </Text>
    </View>
  );
}
