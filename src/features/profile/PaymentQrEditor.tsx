import { useEffect, useState } from 'react';
import { Image, Platform, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { UNREADABLE_PHOTO, imageDecodes } from '@/shared/imageDecodes';
import { useStore, useMe } from '@/store';
import { deletePaymentProfileRemote, savePaymentProfileRemote } from '@/infrastructure/supabase/repositories/settlements.repo';
import { qrImageUrl } from '@/infrastructure/supabase/repositories/storage.repo';
import { Text } from '@/shared/components/Text';
import { Banner, Button, Card, Field, Pill, confirm, notify } from '@/shared/components/ui';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { Dropzone } from '@/shared/components/DesktopViews';
import { haptics } from '@/infrastructure/haptics';
import { toast } from '@/shared/components/Toast';

const PROVIDERS = ['eSewa', 'Khalti', 'Fonepay', 'Bank'];

/** Account → your payment QR: upload (gallery or camera), preview, replace, remove; provider + display name. */
export function PaymentQrEditor() {
  const me = useMe();
  const cloud = useStore((s) => s.session?.mode === 'cloud');
  const current = useStore((s) => s.paymentProfiles.find((p) => p.userId === me));
  const setPaymentProfile = useStore((s) => s.setPaymentProfile);
  const desktop = useDesktop();
  const [provider, setProvider] = useState(current?.providerName ?? '');
  const [display, setDisplay] = useState(current?.accountDisplayName ?? '');
  const [picked, setPicked] = useState<string | null>(null); // new local image, not saved yet
  const [removed, setRemoved] = useState(false);
  const [resolved, setResolved] = useState<{ from: string; url: string } | null>(null);
  const [error, setError] = useState('');
  // Saved details show as friends will see them; the form opens only to edit.
  const [editing, setEditing] = useState(!current);

  const shown = picked ?? (removed ? null : current?.qrUri ?? null);
  const preview = resolved?.from === shown ? resolved.url : null;
  useEffect(() => {
    if (!shown) return;
    let live = true;
    qrImageUrl(shown).then((url) => live && setResolved({ from: shown, url }), () => live && setError('Couldn’t load your saved QR'));
    return () => {
      live = false;
    };
  }, [shown]);

  const pick = async (camera: boolean) => {
    setError('');
    const web = Platform.OS === 'web';
    if (camera && !web && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return setError('Allow camera access in Settings to take a photo');
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, base64: web };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return;
    const a = r.assets[0];
    const uri = web && a.base64 ? `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}` : a.uri;
    // the QR also shows on shared balance links, in any browser
    if (!(await imageDecodes(uri))) return setError(UNREADABLE_PHOTO);
    setPicked(uri);
    setRemoved(false);
  };

  const save = async () => {
    setError('');
    const p = provider.trim(), d = display.trim();
    if (!p) return setError('Choose or type a provider, e.g. eSewa');
    if (p.length > 40 || d.length > 80) return setError('Provider up to 40 characters, name up to 80');
    // Optimistic: the saved card shows now. The repo reads the stored profile before its first await, so start it first.
    const before = current ?? null;
    const upload = cloud ? savePaymentProfileRemote(me, p, d, picked ?? (removed ? 'remove' : 'keep')) : null;
    setPaymentProfile(me, { userId: me, providerName: p, accountDisplayName: d, qrUri: shown, ...(cloud ? null : { demo: true }) });
    upload?.catch((e: any) => {
      setPaymentProfile(me, before);
      setEditing(true);
      toast('Payment details weren’t saved', 'error', e?.message ?? 'Check your connection and try again.');
    });
    setPicked(null);
    setRemoved(false);
    setEditing(false);
    haptics.success();
    notify('Saved', shown ? 'People who owe you can now open your payment QR.' : 'Your payment details are saved.');
  };

  const deleteAll = async () => {
    if (!(await confirm('Delete payment details?', 'Your QR and provider details will be removed.'))) return;
    const before = current ?? null;
    const remote = cloud ? deletePaymentProfileRemote(me) : null; // reads the stored profile before its first await
    setPaymentProfile(me, null);
    remote?.catch((e: any) => {
      setPaymentProfile(me, before);
      toast('Payment details weren’t deleted', 'error', e?.message ?? 'Check your connection and try again.');
    });
    setProvider('');
    setDisplay('');
    setPicked(null);
    setRemoved(false);
  };

  if (current && !editing) {
    return (
      <Card>
        <Text className="text-[14px] text-muted">How friends see it</Text>
        <View className="mt-3 items-center">
          <Text className="text-[17px] font-semibold text-ink">{current.providerName}</Text>
          {!!current.accountDisplayName && <Text className="mt-1 text-sm text-muted">{current.accountDisplayName}</Text>}
          {current.qrUri ? (
            <View className="mt-3 rounded-xl bg-white p-3">
              {preview ? <Image source={{ uri: preview }} style={{ width: 220, height: 220 }} resizeMode="contain" accessibilityLabel="Your payment QR, as friends see it" /> : <View style={{ width: 220, height: 220 }} />}
            </View>
          ) : <Text className="mt-3 text-sm text-muted">No QR image, only the details above</Text>}
        </View>
        {!!error && <Banner ok={false} text={error} />}
        <View className="mt-4"><Button variant="secondary" icon="create" title="Edit payment details" onPress={() => setEditing(true)} /></View>
      </Card>
    );
  }

  return (
    <Card>
      <View className="flex-row flex-wrap gap-y-2">
        {PROVIDERS.map((p) => <Pill key={p} label={p} active={provider === p} onPress={() => setProvider(p)} />)}
      </View>
      <View className="mt-3">
        <Field label="Provider" value={provider} onChangeText={setProvider} placeholder="eSewa, Khalti, bank name…" maxLength={40} />
        <Field label="Name on the account (shown to payers)" value={display} onChangeText={setDisplay} placeholder="e.g. Aarav Shrestha, 98XXXXXXXX" maxLength={80} />
      </View>
      {shown ? (
        <View className="items-center">
          <View className="rounded-xl bg-white p-2">
            {preview ? <Image source={{ uri: preview }} style={{ width: 180, height: 180 }} resizeMode="contain" accessibilityLabel="Your payment QR" /> : <View style={{ width: 180, height: 180 }} />}
          </View>
          {picked && <Text className="mt-2 text-[13px] text-brand">New QR, not saved yet</Text>}
        </View>
      ) : (
        <Text className="mb-1 text-sm text-muted">Add your QR so friends can pay you in one scan</Text>
      )}
      {desktop ? (
        <View className="mt-3">
          <Dropzone
            label={shown ? 'Replace your QR image' : 'Upload your QR image'}
            onPick={(uri) => { setError(''); setPicked(uri); setRemoved(false); }}
            onRemove={shown ? () => { setPicked(null); setRemoved(true); } : undefined}
          />
        </View>
      ) : (
      <View className="mt-3 gap-2">
        {/* two per row: three labelled buttons don't fit a 375px phone */}
        <View className="flex-row gap-2">
          <View className="flex-1"><Button small variant="secondary" icon="image" title={shown ? 'Replace' : 'Gallery'} onPress={() => pick(false)} /></View>
          <View className="flex-1"><Button small variant="secondary" icon="camera" title="Camera" onPress={() => pick(true)} /></View>
        </View>
        {shown && <Button small variant="danger" icon="trash" title="Remove QR" onPress={() => { setPicked(null); setRemoved(true); }} />}
      </View>
      )}
      {!!error && <Banner ok={false} text={error} />}
      <View className="mt-3"><Button title="Save payment details" onPress={save} /></View>
      {current && <View className="mt-2"><Button small variant="ghost" title="Cancel" onPress={() => { setPicked(null); setRemoved(false); setProvider(current.providerName); setDisplay(current.accountDisplayName ?? ''); setEditing(false); }} /></View>}
      {current && <View className="mt-1"><Button small variant="ghost" title="Delete payment details" onPress={deleteAll} /></View>}
    </Card>
  );
}
