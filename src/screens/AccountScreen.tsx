import { type ComponentRef, useRef, useState } from 'react';
import { Platform, ScrollView, Share, View } from 'react-native';
import { router, useScrollToTop } from 'expo-router';
import { useStore, useMe } from '@/store';
import { CATEGORIES } from '@/core/categories/categories';
import { localDate } from '@/core/sharing/expenseSummary';
import { CURRENCIES } from '@/core/money/currency';
import { signOut } from '@/infrastructure/supabase/repositories/auth.repo';
import { syncNow, updateProfileRemote } from '@/infrastructure/supabase/repositories/sync.repo';
import { Text } from '@/shared/components/Text';
import { Button, Card, Pill, SectionTitle, Toggle, confirm, notify } from '@/shared/components/ui';
import { PaymentQrEditor } from '@/components/PaymentQrEditor';
import { ChangePassword, ProfileCard } from '@/components/ProfileEditor';
import type { Currency, NotificationPrefs } from '@/core/types';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { AccountSettings } from '@/shared/components/DesktopViews';
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export const PREFS: [keyof NotificationPrefs, string, string][] = [
  ['expenses', 'Expenses', 'New, edited and deleted expenses you are part of'],
  ['groups', 'Groups', 'When you are added to or removed from a group'],
  ['payments', 'Payments', 'Payments to confirm, confirmed or rejected'],
];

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
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scroll);
  const s = useStore();
  const [syncing, setSyncing] = useState(false);
  const desktop = useDesktop();
  const cur = s.defaultCurrency;

  const name = (id: string) => s.users.find((u) => u.id === id)?.name ?? id;
  const exportCsv = () => {
    const rows = [['Date', 'Group', 'Description', 'Category', 'Amount', 'Currency', 'Original amount', 'Original currency', 'Rate', 'Paid by', 'Your share', 'Deleted']];
    for (const e of s.expenses) {
      rows.push([
        localDate(e.date), s.groups.find((g) => g.id === e.groupId)?.name ?? 'Non-group', e.description, CATEGORIES[e.category].label,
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

  /** Cloud: the profile row is updated first (it's the source of truth on every device), then this device. */
  const saveSetting = async (patch: { defaultCurrency?: Currency; notificationPrefs?: NotificationPrefs }) => {
    try {
      if (s.session?.mode === 'cloud') await updateProfileRemote(patch);
      if (patch.defaultCurrency) s.setDefaultCurrency(patch.defaultCurrency);
      if (patch.notificationPrefs) s.setNotificationPrefs(patch.notificationPrefs);
    } catch (e: any) {
      notify('Couldn’t save the setting', e?.message ?? String(e));
    }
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

  if (desktop) {
    const resetDemo = async () => (await confirm('Reset demo?', 'All demo changes will be replaced with fresh sample data.')) && s.loginDemo();
    return <AccountSettings a={{ saveSetting, exportCsv, exportJson, doSync, syncing, resetDemo, logout }} />;
  }

  return (
    <ScrollView ref={scroll} className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-32">
      <ProfileCard />

      <SectionTitle>Your payment QR</SectionTitle>
      <PaymentQrEditor />

      <SectionTitle>Display currency</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {CURRENCIES.map((c) => <Pill key={c.code} label={`${c.symbol} ${c.code}`} active={cur === c.code} onPress={() => saveSetting({ defaultCurrency: c.code })} />)}
      </ScrollView>
      <Text className="mt-2 text-xs leading-4 text-muted">Used for friend totals, new groups and combined insights. Expenses keep their own currency.</Text>

      <SectionTitle>Notifications</SectionTitle>
      <Card className="py-1">
        {PREFS.map(([key, label, sub], i) => (
          <View key={key} className={`min-h-14 flex-row items-center py-2 ${i ? 'border-t border-line' : ''}`}>
            <View className="flex-1 pr-3">
              <Text className="text-[15px] text-ink">{label}</Text>
              <Text className="mt-0.5 text-xs text-muted">{sub}</Text>
            </View>
            <Toggle value={s.notificationPrefs[key]} onValueChange={(v) => saveSetting({ notificationPrefs: { ...s.notificationPrefs, [key]: v } })} accessibilityLabel={label} />
          </View>
        ))}
      </Card>
      {s.session?.mode === 'demo' && <Text className="mt-2 text-xs text-muted">Demo: preferences filter the sample notifications on this device.</Text>}

      {s.session?.mode === 'cloud' && (
        <>
          <SectionTitle>Password</SectionTitle>
          <ChangePassword />
        </>
      )}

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
