import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useStore, useMe } from '@/store';
import { CATEGORIES } from '@/core/categories/categories';
import { formatMoney } from '@/core/money/currency';
import { currentReceipt } from '@/core/splitting/expenseForm';
import { receiptUrl } from '@/infrastructure/supabase/repositories/storage.repo';
import { Text } from '@/shared/components/Text';
import { CategoryTile } from '@/shared/components/icons';
import { ShareExpense } from './ShareExpense';
import { Avatar, Button, Card, Empty, SectionTitle, confirm, goBack, relDate, Input } from '@/shared/components/ui';
import { toast } from '@/shared/components/Toast';

const MODE_LABEL = { equal: 'equally', exact: 'by exact amounts', percent: 'by percentages', shares: 'by shares', adjust: 'equally with adjustments', items: 'by item' };

export default function ExpenseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { expenses, users, groups, addComment, deleteExpense } = useStore();
  const [comment, setComment] = useState('');
  const [signed, setSigned] = useState<{ uri: string; url: string } | null>(null);
  const e = expenses.find((x) => x.id === id);
  // Only the current photo: one removed or replaced under Edit (this screen stays mounted) disappears.
  const receipt = currentReceipt(signed, e?.receiptUri);

  useEffect(() => {
    const uri = e?.receiptUri;
    if (uri) receiptUrl(uri).then((url) => setSigned({ uri, url }), () => setSigned(null));
  }, [e?.receiptUri]);

  if (!e) return <Empty icon="receipt" title="This expense isn’t on this device" body="It may have been removed, or hasn’t synced yet" action={{ label: 'Go back', onPress: () => goBack() }} />;
  const user = (uid: string) => users.find((u) => u.id === uid);
  const nm = (uid: string) => (uid === me ? 'You' : user(uid)?.name ?? '?');
  const money = (v: number) => formatMoney(v, e.currency);
  const group = groups.find((g) => g.id === e.groupId);
  const cat = CATEGORIES[e.category];

  const remove = async () => {
    if (!(await confirm('Delete this expense?', `"${e.description}" comes off everyone's balances. Activity keeps a record of it.`))) return;
    deleteExpense(e.id);
    toast('Expense deleted');
    goBack(group ? `/group/${group.id}` : '/');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: 'Expense' }} />
      <ScrollView contentContainerClassName="p-4 pb-16">
        <Card>
          <View className="flex-row items-center">
            <CategoryTile category={e.category} size={52} />
            <View className="ml-3 flex-1">
              <Text className={`text-[17px] font-medium text-ink ${e.deletedAt ? 'line-through' : ''}`}>{e.description}</Text>
              <Text className="mt-0.5 text-[28px] font-semibold tracking-tight text-ink">{money(e.amount)}</Text>
            </View>
          </View>
          {e.originalCurrency !== e.currency && (
            <Text className="mt-2 text-sm text-muted">Entered as {formatMoney(e.originalAmount, e.originalCurrency)} @ {e.exchangeRate} {e.currency}/{e.originalCurrency}</Text>
          )}
          <Text className="mt-2 text-xs text-muted">
            {cat.label} · {group ? group.name : 'Non-group'} · {new Date(e.date).toLocaleDateString()} · added by {nm(e.createdBy)}
            {e.recurring !== 'none' ? ` · repeats ${e.recurring}` : ''}
          </Text>
          {e.deletedAt && <Text className="mt-2 text-sm font-medium text-owe">Deleted {relDate(e.deletedAt)}</Text>}
        </Card>

        <SectionTitle>Paid by</SectionTitle>
        <Card>
          {e.payers.map((p) => (
            <View key={p.userId} className="min-h-11 flex-row items-center py-1.5">
              <Avatar user={user(p.userId)} size={30} />
              <Text className="ml-3 flex-1 text-[15px] text-ink">{nm(p.userId)} paid</Text>
              <Text className="text-[15px] font-medium text-ink">{money(p.amount)}</Text>
            </View>
          ))}
        </Card>

        <SectionTitle>Split {MODE_LABEL[e.splitMode]}</SectionTitle>
        <Card>
          {e.splits.map((s) => {
            const paid = e.payers.find((p) => p.userId === s.userId)?.amount ?? 0;
            return (
              <View key={s.userId} className="min-h-12 flex-row items-center py-2">
                <Avatar user={user(s.userId)} size={30} />
                <View className="ml-3 flex-1">
                  <Text className="text-[15px] text-ink">{nm(s.userId)} {s.userId === me ? 'owe' : 'owes'}</Text>
                  {paid - s.amount !== 0 && (
                    <Text className={`text-xs ${paid - s.amount > 0 ? 'text-owed' : 'text-owe'}`}>
                      {paid - s.amount > 0 ? 'gets back' : 'net owes'} {money(Math.abs(paid - s.amount))}
                    </Text>
                  )}
                </View>
                <Text className="text-[15px] font-medium text-ink">{money(s.amount)}</Text>
              </View>
            );
          })}
        </Card>

        {e.itemSplit && (
          <>
            <SectionTitle>Items{e.itemSplit.merchant ? ` · ${e.itemSplit.merchant}` : ''}</SectionTitle>
            <Card>
              {e.itemSplit.items.map((it) => (
                <View key={it.id} className="min-h-10 flex-row items-center py-1.5">
                  <View className="flex-1">
                    <Text className="text-[15px] text-ink">{it.quantity !== 1 ? `${it.quantity} × ` : ''}{it.name}</Text>
                    <Text className="mt-0.5 text-xs text-muted">{it.assignees.map((a) => `${nm(a.userId)}${a.weight > 1 ? ` ×${a.weight}` : ''}`).join(', ')}</Text>
                  </View>
                  <Text className="text-[15px] text-ink">{formatMoney(it.price, e.originalCurrency)}</Text>
                </View>
              ))}
              {([['Tax', e.itemSplit.tax], ['Service charge', e.itemSplit.serviceCharge], ['Discount', -e.itemSplit.discount]] as const).filter(([, v]) => v).map(([l, v]) => (
                <View key={l} className="flex-row justify-between py-1"><Text className="text-sm text-muted">{l}</Text><Text className="text-sm text-muted">{formatMoney(v, e.originalCurrency)}</Text></View>
              ))}
              <Text className="mt-1 text-xs text-muted">Extras split {e.itemSplit.allocation === 'manual' ? 'by hand' : 'in proportion to what each person had'}</Text>
            </Card>
          </>
        )}

        <ShareExpense e={e} />

        {(!!e.notes || receipt) && <SectionTitle>Notes and receipt</SectionTitle>}
        {!!e.notes && <Card className="mb-2"><Text className="text-ink">{e.notes}</Text></Card>}
        {receipt && <Image source={{ uri: receipt }} className="h-64 w-full rounded-2xl" resizeMode="cover" accessibilityLabel="Receipt photo" />}

        <SectionTitle>Comments</SectionTitle>
        {e.comments.length === 0 && <Text className="mb-3 text-sm text-muted">Questions and notes about this expense will show here</Text>}
        {e.comments.map((c) => (
          <View key={c.id} className={`mb-2 flex-row ${c.userId === me ? 'flex-row-reverse' : ''}`}>
            <Avatar user={user(c.userId)} size={28} />
            <View className={`mx-2 max-w-[75%] rounded-2xl px-3 py-2 ${c.userId === me ? 'bg-ink' : 'bg-surface border border-line'}`}>
              <Text className={c.userId === me ? 'text-canvas' : 'text-ink'}>{c.text}</Text>
              <Text className={`mt-0.5 text-[11px] ${c.userId === me ? 'text-canvas/60' : 'text-muted'}`}>{nm(c.userId)} · {relDate(c.at)}</Text>
            </View>
          </View>
        ))}
        {!e.deletedAt && (
          <View className="mt-1 flex-row items-center">
            <Input
              value={comment}
              onChangeText={setComment}
              placeholder="Comment"
              placeholderTextColor="#9b9b9b"
              maxLength={2000}
              accessibilityLabel="Comment"
              className="mr-2 h-11 flex-1 rounded-full border bg-surface px-4 text-[16px] text-ink"
              onSubmitEditing={() => { addComment(e.id, comment); setComment(''); }}
              returnKeyType="send"
            />
            <Button small title="Post" disabled={!comment.trim()} onPress={() => { addComment(e.id, comment); setComment(''); }} />
          </View>
        )}

        {!e.deletedAt && (
          <View className="mt-8 flex-row gap-3">
            <View className="flex-1"><Button variant="secondary" icon="create" title="Edit" onPress={() => router.push({ pathname: '/expense/add', params: { expenseId: e.id } })} /></View>
            <View className="flex-1"><Button variant="danger" icon="trash" title="Delete" onPress={remove} /></View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
