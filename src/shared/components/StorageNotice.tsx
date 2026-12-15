import { useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from './Text';
import { Button } from './ui';
import { useHydrated } from '../hooks/useHydrated';

const KEY = 'fx-storage-notice';

/**
 * The web's cookie notice. fracX sets no cookies and no ads (page speed is measured without either): it only keeps the sign-in and an
 * offline copy of the ledger in this browser, which the service needs to work, so there is nothing to opt into
 * and the notice only informs. Seen once per browser; the apps don't need it.
 */
export function StorageNotice() {
  const [dismissed, setDismissed] = useState(false);
  // Hidden until hydrated, so the browser's first render matches the pre-rendered page (which can't know)
  const hydrated = useHydrated();
  if (Platform.OS !== 'web' || !hydrated || dismissed || localStorage.getItem(KEY) === '1') return null;
  const ok = () => { localStorage.setItem(KEY, '1'); setDismissed(true); };
  return (
    <View accessibilityRole="alert" className="absolute inset-x-3 bottom-3 z-50 mx-auto max-w-xl flex-row flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4">
      <Text className="min-w-[220px] flex-1 text-sm leading-5 text-muted">
        No cookies or ads. fracX only keeps your sign-in and an offline copy of your ledger in this browser, so it works.{' '}
        <Text className="text-sm text-brand underline" accessibilityRole="link" onPress={() => router.push('/privacy')}>Privacy policy</Text>
      </Text>
      <Button small variant="secondary" title="OK" onPress={ok} />
    </View>
  );
}
