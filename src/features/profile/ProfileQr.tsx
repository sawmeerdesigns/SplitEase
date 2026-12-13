import { type ComponentRef, useRef, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import QRCode from 'react-native-qrcode-svg';
import { useMe, useStore } from '@/store';
import { friendLink } from '@/core/sharing/friendLink';
import { saveImageToDevice } from '@/infrastructure/share-image/index';
import { Text } from '@/shared/components/Text';
import { Button, Card, notify } from '@/shared/components/ui';
import { toast } from '@/shared/components/Toast';

/** Your profile QR: a friend scans it (Friends → scan) to add you. Holds only your email, as a fracX link. */
export function ProfileQr() {
  const me = useMe();
  const user = useStore((s) => s.users.find((u) => u.id === me));
  const tile = useRef<ComponentRef<typeof View>>(null);
  const [saving, setSaving] = useState(false);
  if (!user?.email) return null;
  const link = friendLink(user.email);
  const message = `Add me on fracX: ${link}`;
  // Desktop browsers without a share sheet: copy the link instead.
  const share = () => (Platform.OS === 'web' && !navigator.share
    ? navigator.clipboard.writeText(message).then(() => toast('Link copied'))
    : Share.share({ message }));
  // The white QR tile as a PNG: downloaded on the web, saved to Photos on phones.
  const download = async () => {
    setSaving(true);
    try {
      const uri = await captureRef(tile.current as never, { format: 'png', quality: 1, result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile' });
      const r = await saveImageToDevice(uri, 'fracx-profile-qr.png');
      if (r === 'saved') toast(Platform.OS === 'web' ? 'QR downloaded' : 'QR saved to your photos');
      else notify('Photo access needed', 'Allow photo access in Settings to save your QR');
    } catch (e: any) {
      notify('Couldn’t save the QR', e?.message ?? '');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card>
      <View className="items-center">
        <View ref={tile} collapsable={false} className="rounded-2xl bg-white p-3">
          <QRCode value={link} size={180} />
        </View>
        <Text className="mt-3 text-[15px] font-semibold text-ink">{user.name}</Text>
        <Text className="mt-0.5 text-sm text-muted">Friends scan this in fracX to add you</Text>
      </View>
      <View className="mt-4 flex-row gap-2">
        <View className="flex-1"><Button variant="secondary" icon="download" title="Download QR" pending={saving && 'Saving…'} onPress={download} /></View>
        <View className="flex-1"><Button variant="secondary" icon="share" title="Share" onPress={share} /></View>
      </View>
    </Card>
  );
}
