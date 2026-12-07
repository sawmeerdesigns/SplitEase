import { useState } from 'react';
import { Platform, ScrollView, Share, View } from 'react-native';
import { router } from 'expo-router';
import { useStore, useMe, useUser } from '../store';
import { mySpending } from '../utils/balances';
import { CATEGORIES } from '../utils/categories';
import { CURRENCIES, formatMoney } from '../utils/currency';
import { signOut, syncNow } from '../services/sync';
import { Text } from '../components/Text';
import { Avatar, Button, Card, Pill, SectionTitle, Segmented, confirm, notify, relDate } from '../components/ui';
import { BarChart, RankList } from '../components/Charts';
import { PaymentQrEditor } from '../components/PaymentQrEditor';
import type { Category } from '../types';

const monthKey = (d: Date) => d.getFullYear() * 12 + d.getMonth(); // local time, not UTC
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

async function exportFile(name: string, mime: string, content: string) {
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    a.click();
    return;
  }
  // ponytail: native shares the text via the OS sheet (Mail, Drive, Notes…). Add expo-file-system + expo-sharing for a real file attachment if needed.
  await Share.share({ title: name, message: content });
}

export default function AccountScreen() {
  const me = useMe();
  const user = useUser(me);
  const s = useStore();
  const [range, setRange] = useState<'month' | 'all'>('month');
  const [syncing, setSyncing] = useState(false);
  const cur = s.defaultCurrency;

  const spend = mySpending(s.expenses, me, cur);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const inRange = spend.filter((x) => range === 'all' || x.date >= monthStart);
  const byCat: Partial<Record<Category, number>> = {};
  inRange.forEach((x) => (byCat[x.category] = (byCat[x.category] ?? 0) + x.amount));
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - 5 + i, 1);
    return {
      label: d.toLocaleDateString(undefined, { month: 'short' }),
      value: spend.filter((x) => monthKey(new Date(x.date)) === monthKey(d)).reduce((a, x) => a + x.amount, 0),
    };
  });

  const name = (id: string) => s.users.find((u) => u.id === id)?.name ?? id;
  const exportCsv = () => {
    const rows = [['Date', 'Group', 'Description', 'Category', 'Amount', 'Currency', 'Original amount', 'Original currency', 'Rate', 'Paid by', 'Your share', 'Deleted']];
    for (const e of s.expenses) {
      rows.push([
        e.date.slice(0, 10), s.groups.find((g) => g.id === e.groupId)?.name ?? 'Non-group', e.description, CATEGORIES[e.category].label,
        (e.amount / 100).toFixed(2), e.currency, (e.originalAmount / 100).toFixed(2), e.originalCurrency, String(e.exchangeRate),
        e.payers.map((p) => `${name(p.userId)} ${(p.amount / 100).toFixed(2)}`).join('; '),
        ((e.splits.find((x) => x.userId === me)?.amount ?? 0) / 100).toFixed(2), e.deletedAt ? 'yes' : '',
      ]);
    }
    exportFile('splitease-expenses.csv', 'text/csv', rows.map((r) => r.map(csvCell).join(',')).join('\n'));
  };
  const exportJson = () => {
    const { users, groups, expenses, settlements, activity, notifications } = s;
    exportFile('splitease-backup.json', 'application/json', JSON.stringify({ exportedAt: new Date().toISOString(), users, groups, expenses, settlements, activity, notifications }, null, 2));
  };

  const doSync = async () => {
    setSyncing(true);
    try {
      await syncNow();
      notify('Synced', 'Your data is up to date.');
    } catch (e: any) {
      notify('Sync failed', e?.message ?? String(e));
    } finally {
      setSyncing(false);
    }
  };

  const logout = async () => {
    if (s.session?.mode === 'cloud') {
      // Push pending changes first; only warn about data loss if that actually fails.
      const pending = await syncNow().then(() => useStore.getState().dirty.length, () => useStore.getState().dirty.length);
      if (pending && !(await confirm('Unsynced changes', `${pending} change(s) could not be synced and will be lost if you log out now. Log out anyway?`))) return;
      if (!pending && !(await confirm('Log out?', 'Your data is synced to the cloud.'))) return;
    } else if (!(await confirm('Log out?', 'The demo workspace will be cleared.'))) return;
    await signOut();
    router.replace('/login');
  };

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-32">
      <Card className="flex-row items-center">
        <Avatar user={user} size={56} />
        <View className="ml-3 flex-1">
          <Text className="text-[17px] font-semibold text-ink">{user?.name}</Text>
          <Text className="mt-0.5 text-sm text-muted">{user?.email}</Text>
          <View className="mt-1.5 flex-row items-center">
            <View className={`mr-1.5 h-1.5 w-1.5 rounded-full ${s.session?.mode === 'demo' ? 'bg-muted' : s.syncState === 'error' ? 'bg-owe' : 'bg-owed'}`} />
            <Text className="text-xs text-muted">
              {s.session?.mode === 'demo' ? 'Demo workspace, stored on this device' : s.syncState === 'syncing' ? 'Syncing' : s.lastSyncedAt ? `Synced ${relDate(s.lastSyncedAt).toLowerCase()}` : 'Not synced yet'}
            </Text>
          </View>
        </View>
      </Card>

      <SectionTitle>Your payment QR</SectionTitle>
      <PaymentQrEditor />

      <SectionTitle>Default currency</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {CURRENCIES.map((c) => <Pill key={c.code} label={`${c.symbol} ${c.code}`} active={cur === c.code} onPress={() => s.setDefaultCurrency(c.code)} />)}
      </ScrollView>

      {/* Main chart first and largest; the category breakdown is a smaller ranked list */}
      <SectionTitle>Your share of spending</SectionTitle>
      <Card>
        <Text className="text-[13px] text-muted">This month</Text>
        <Text className="mt-1 text-[28px] font-semibold tracking-tight text-ink">{formatMoney(months[5].value, cur)}</Text>
        <Text className="mb-4 mt-0.5 text-xs text-muted">
          {months[4].value ? `${months[5].value >= months[4].value ? '+' : '−'}${formatMoney(Math.abs(months[5].value - months[4].value), cur)} vs last month` : 'No spending last month'}
        </Text>
        <BarChart data={months} />
      </Card>
      <Text className="mt-2 text-xs leading-4 text-muted">Your share of each expense, converted to {cur}. All time {formatMoney(spend.reduce((a, x) => a + x.amount, 0), cur)}</Text>

      <SectionTitle>By category</SectionTitle>
      <Card>
        <View className="mb-5"><Segmented value={range} onChange={setRange} options={[{ value: 'month', label: 'This month' }, { value: 'all', label: 'All time' }]} /></View>
        <RankList
          currency={cur}
          empty={range === 'month' ? 'Your share of this month’s expenses will show here' : 'Your share of expenses will show here'}
          data={(Object.keys(byCat) as Category[]).map((c) => ({ label: CATEGORIES[c].label, icon: CATEGORIES[c].icon, value: byCat[c]! }))}
        />
      </Card>

      <SectionTitle>Export</SectionTitle>
      <View className="flex-row gap-3">
        <View className="flex-1"><Button variant="secondary" icon="download" title="CSV" onPress={exportCsv} /></View>
        <View className="flex-1"><Button variant="secondary" icon="download" title="JSON backup" onPress={exportJson} /></View>
      </View>

      {s.session?.mode === 'cloud' && (
        <>
          <SectionTitle>Cloud sync</SectionTitle>
          <Button variant="secondary" icon="refresh" title="Sync now" pending={syncing && 'Syncing…'} onPress={doSync} />
        </>
      )}

      <SectionTitle>Session</SectionTitle>
      {s.session?.mode === 'demo' && (
        <View className="mb-3">
          <Button variant="secondary" icon="refresh" title="Reset demo data" onPress={async () => (await confirm('Reset demo?', 'All demo changes will be replaced with fresh sample data.')) && s.loginDemo()} />
        </View>
      )}
      <Button variant="danger" title="Log out" onPress={logout} />
      <Text className="mt-8 text-center text-xs text-muted">SplitEase 1.0 · no ads, no limits</Text>
    </ScrollView>
  );
}
