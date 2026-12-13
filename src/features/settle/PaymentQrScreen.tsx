import { useEffect, useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useStore } from '@/store';
import { paymentQrView } from '@/core/payment-qr/paymentQr';
import { qrImageUrl } from '@/infrastructure/supabase/repositories/storage.repo';
import { saveQrToDevice, shareQr } from '@/infrastructure/share-image/index';
import { Text } from '@/shared/components/Text';
import { Banner, Button, Empty, notify } from '@/shared/components/ui';

/**
 * Read-only: shows the recipient's QR so you can pay them in your own wallet/bank app.
 * Nothing here records or changes a payment; record it afterwards with "I've paid".
 */
export default function PaymentQrScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const profiles = useStore((s) => s.paymentProfiles);
  const users = useStore((s) => s.users);
  const view = paymentQrView(profiles, users, userId);
  const storedUri = view.kind === 'qr' ? view.uri : null;
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);

  useEffect(() => {
    if (!storedUri) return;
    let live = true;
    qrImageUrl(storedUri).then((u) => live && setUrl(u), (e) => live && setError(e?.message ?? 'Could not load the QR image'));
    return () => {
      live = false;
    };
  }, [storedUri]);

  if (view.kind === 'none') {
    return (
      <View className="flex-1 bg-canvas">
        <Stack.Screen options={{ title: 'Payment QR' }} />
        <Empty icon="qr-code" title={view.title} body={view.message} />
      </View>
    );
  }

  const run = async (what: 'save' | 'share') => {
    if (!url) return;
    setBusy(what);
    try {
      if (what === 'save') {
        const r = await saveQrToDevice(url, view.fileName);
        notify(r === 'saved' ? 'Saved' : 'Photo access needed', r === 'saved' ? 'The QR is in your photos.' : 'Allow fracX to add photos in Settings, then try again.');
      } else {
        const r = await shareQr(url, view.fileName);
        if (r === 'downloaded') notify('Downloaded', 'This browser can’t share images, so the QR was downloaded instead.');
      }
    } catch (e: any) {
      notify(what === 'save' ? 'Couldn’t save the QR' : 'Couldn’t share the QR', e?.message ?? String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="items-center p-4 pb-16">
      <Stack.Screen options={{ title: 'Payment QR' }} />
      <Text className="text-[17px] font-semibold text-ink">{view.title}</Text>
      <Text className="mt-1 text-sm text-muted">{view.providerName}{view.accountDisplayName ? `, ${view.accountDisplayName}` : ''}</Text>
      {view.demo && <View className="mt-3 w-full"><Banner ok={false} text="Demo QR: a sample picture, not a real payment code" /></View>}
      <View className="mt-4 rounded-xl bg-white p-3">
        {url ? (
          <Image source={{ uri: url }} style={{ width: 260, height: 260 }} resizeMode="contain" accessibilityLabel={`${view.providerName} payment QR`} />
        ) : (
          // Loading: a placeholder the size of the QR, so nothing moves when it lands. The white tile stays white in dark mode.
          <View style={{ width: 260, height: 260 }} className={`items-center justify-center rounded-lg ${error ? '' : 'bg-neutral-100'}`} accessibilityLabel={error ? undefined : 'Loading QR'}>
            {!!error && <Text className="px-4 text-center text-sm text-neutral-500">{error}</Text>}
          </View>
        )}
      </View>
      <View className="mt-6 w-full flex-row gap-3">
        <View className="flex-1"><Button variant="secondary" icon="download" title="Save" pending={busy === 'save' && 'Saving…'} disabled={!url} onPress={() => run('save')} /></View>
        <View className="flex-1"><Button variant="secondary" icon="share" title="Share" pending={busy === 'share' && 'Opening…'} disabled={!url} onPress={() => run('share')} /></View>
      </View>
      <Text className="mt-4 max-w-sm text-center text-[13px] leading-5 text-muted">
        Scan it in your wallet or bank app. fracX never takes payments. After you pay, go back and tap “I’ve paid” so they can confirm it.
      </Text>
    </ScrollView>
  );
}
