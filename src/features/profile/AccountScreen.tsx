import { type ComponentRef, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useScrollToTop } from 'expo-router';
import { COLORS, useStore, useMe } from '@/store';
import { CATEGORIES } from '@/core/categories/categories';
import { localDate } from '@/core/sharing/expenseSummary';
import { signOut } from '@/infrastructure/supabase/repositories/auth.repo';
import { syncNow, updateProfileRemote } from '@/infrastructure/supabase/repositories/sync.repo';
import { Text } from '@/shared/components/Text';
import { Button, Disclosure, SectionTitle, Segmented, Toggle, confirm, notify } from '@/shared/components/ui';
import { PaymentQrEditor } from './PaymentQrEditor';
import { ProfileQr } from './ProfileQr';
import { ChangePassword, ProfileCard } from './ProfileEditor';
import type { Currency, NotificationPrefs } from '@/core/types';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { AccountSettings } from '@/shared/components/DesktopViews';
import { importBackup, parseBackup } from '@/core/sharing/backupImport';
import { uid } from '@/core/ids/id';
import { pickTextFile, saveTextFile } from '@/infrastructure/backup-file';
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export const PREFS: [keyof NotificationPrefs, string, string][] = [
  ['expenses', 'Expenses', 'New, edited and deleted expenses you are part of'],
  ['groups', 'Groups', 'When you are added to or removed from a group'],
  ['payments', 'Payments', 'Payments to confirm, confirmed or rejected'],
];

const exportFile = (name: string, mime: string, content: string) =>
  saveTextFile(name, mime, content).catch((e: any) => notify('Couldn’t save the file', e?.message ?? String(e)));

export default function AccountScreen() {
  const me = useMe();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scroll);
  const s = useStore();
  const [syncing, setSyncing] = useState(false);
  const desktop = useDesktop();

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
    exportFile('fracx-expenses.csv', 'text/csv', rows.map((r) => r.map(csvCell).join(',')).join('\n'));
  };
  const exportJson = () => {
    const { users, groups, expenses, settlements, activity, notifications } = s;
    exportFile('fracx-backup.json', 'application/json', JSON.stringify({ exportedAt: new Date().toISOString(), meId: me, users, groups, expenses, settlements, activity, notifications }, null, 2));
  };

  /** A backup from another account (or this one) is added as a copy: see core/sharing/backupImport. */
  const importJson = async () => {
    try {
      const text = await pickTextFile();
      if (text === null) return;
      const st = useStore.getState();
      const rows = importBackup(parseBackup(text), me, {
        newId: uid, myEmail: st.users.find((u) => u.id === me)?.email, note: 'Imported from a backup',
        colorFor: (i) => COLORS[(st.users.length + i) % COLORS.length],
      });
      if (!rows.groups.length && !rows.expenses.length && !rows.settlements.length) return notify('Nothing to import', 'That backup has no groups, expenses or payments you were part of.');
      const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
      const what = `${n(rows.groups.length, 'group')}, ${n(rows.expenses.length, 'expense')}, ${n(rows.settlements.length, 'payment')} and ${n(rows.guests.length, 'person', 'people')}`;
      if (!(await confirm('Import this backup?', `Adds ${what} to this account as a copy. People come in as guests; you can link them to their accounts later. Your current data stays.`))) return;
      st.importRows(rows);
      if (st.session?.mode === 'cloud') syncNow().catch(() => {}); // failures stay queued and retry
      notify('Backup imported', `Added ${what}.`);
    } catch (e: any) {
      notify('Couldn’t import that file', e?.message ?? String(e));
    }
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
      // Push pending changes first (only when there are any, so a synced account logs out without waiting); warn only if that fails.
      const dirty = () => useStore.getState().dirty.length;
      const pending = dirty() ? await syncNow().then(dirty, dirty) : 0;
      if (pending && !(await confirm('Unsynced changes', `${pending} change(s) could not be synced and will be lost if you log out now. Log out anyway?`))) return;
      if (!pending && !(await confirm('Log out?', 'Your data is synced to the cloud.'))) return;
    } else if (!(await confirm('Log out?', 'The demo workspace will be cleared.'))) return;
    await signOut();
    router.replace('/login');
  };

  // Two steps: this dialog, then typing their name on the next screen
  const deleteAccount = async () => {
    if (await confirm('Delete your account?', 'Your profile, pictures and share links are removed for good. Expenses you share stay for the others, under “Deleted user”. Next, you’ll type your name to confirm.')) router.push('/delete-account');
  };

  if (desktop) {
    const resetDemo = async () => (await confirm('Reset demo?', 'All demo changes will be replaced with fresh sample data.')) && s.loginDemo();
    return <AccountSettings a={{ saveSetting, exportCsv, exportJson, importJson, doSync, syncing, resetDemo, logout, deleteAccount }} />;
  }

  return (
    <ScrollView ref={scroll} className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-32">
      <ProfileCard />

      {/* Every section stays folded until tapped, so the page reads as a short list */}
      <Disclosure title="Appearance" summary={{ system: 'Same as your phone', light: 'Light', dark: 'Dark' }[s.theme]}>
        <Segmented value={s.theme} onChange={s.setTheme}
          options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </Disclosure>

      <Disclosure title="Your QR" summary="Friends scan it to add you">
        <ProfileQr />
      </Disclosure>

      <Disclosure title="Your payment QR" summary="Shown to people who owe you">
        <PaymentQrEditor />
      </Disclosure>

      <Disclosure title="Notifications" summary="What you’re told about">
      <View>
        {PREFS.map(([key, label, sub], i) => (
          <View key={key} className="min-h-14 flex-row items-center py-2">
            <View className="flex-1 pr-3">
              <Text className="text-[15px] text-ink">{label}</Text>
              <Text className="mt-0.5 text-[13px] text-muted">{sub}</Text>
            </View>
            <Toggle value={s.notificationPrefs[key]} onValueChange={(v) => saveSetting({ notificationPrefs: { ...s.notificationPrefs, [key]: v } })} accessibilityLabel={label} />
          </View>
        ))}
      </View>
      {s.session?.mode === 'demo' && <Text className="mt-2 text-[13px] text-muted">Demo: preferences filter the sample notifications on this device.</Text>}
      </Disclosure>

      {/* Occasional tasks stay folded until asked for */}
      {s.session?.mode === 'cloud' && (
        <Disclosure title="Change password">
          <ChangePassword plain />
        </Disclosure>
      )}

      <Disclosure title="Export and import" summary="Download a CSV or JSON backup, or bring one in">
        <View className="flex-row gap-3">
          <View className="flex-1"><Button variant="secondary" icon="download" title="CSV" onPress={exportCsv} /></View>
          <View className="flex-1"><Button variant="secondary" icon="download" title="JSON backup" onPress={exportJson} /></View>
        </View>
        <View className="mt-6"><Button variant="secondary" icon="cloud-upload" title="Import a JSON backup" onPress={importJson} /></View>
        <Text className="mt-2 text-[13px] text-muted">Moving from another account? Download its JSON backup there, then import it here. It’s added as a copy.</Text>
      </Disclosure>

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
      {s.session?.mode === 'cloud' && (
        <View className="mt-6"><Button variant="ghost" title="Delete account" onPress={deleteAccount} /></View>
      )}
    </ScrollView>
  );
}
