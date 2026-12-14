import { useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from './Text';
import { Button } from './ui';

const KEY = 'fx-storage-notice';

/**
 * The web's cookie notice. fracX sets no cookies and has no analytics: it only keeps the sign-in and an
 * offline copy of the ledger in this browser, which the service needs to work, so there is nothing to opt into
 * and the notice only informs. Seen once per browser; the apps don't need it.
 */
export function StorageNotice() {
  const [seen, setSeen] = useState(() => Platform.OS !== 'web' || typeof localStorage === 'undefined' || localStorage.getItem(KEY) === '1');
  if (seen) return null;
  const ok = () => { localStorage.setItem(KEY, '1'); setSeen(true); };
  return (
    <View accessibilityRole="alert" className="absolute inset-x-3 bottom-3 z-50 mx-auto max-w-xl flex-row flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4">
      <Text className="min-w-[220px] flex-1 text-sm leading-5 text-muted">
        No cookies, ads or analytics. fracX only keeps your sign-in and an offline copy of your ledger in this browser, so it works.{' '}
        <Text className="text-sm text-brand" accessibilityRole="link" onPress={() => router.push('/privacy')}>Privacy policy</Text>
      </Text>
      <Button small variant="secondary" title="OK" onPress={ok} />
    </View>
  );
}
