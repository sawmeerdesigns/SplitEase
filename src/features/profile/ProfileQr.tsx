import { Platform, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useMe, useStore } from '@/store';
import { friendLink } from '@/core/sharing/friendLink';
import { Text } from '@/shared/components/Text';
import { Button, Card } from '@/shared/components/ui';
import { toast } from '@/shared/components/Toast';

/** Your profile QR: a friend scans it (Friends → scan) to add you. Holds only your email, as a fracX link. */
export function ProfileQr() {
  const me = useMe();
  const user = useStore((s) => s.users.find((u) => u.id === me));
  if (!user?.email) return null;
  const link = friendLink(user.email);
  const message = `Add me on fracX: ${link}`;
  // Desktop browsers without a share sheet: copy the link instead.
  const share = () => (Platform.OS === 'web' && !navigator.share
    ? navigator.clipboard.writeText(message).then(() => toast('Link copied'))
    : Share.share({ message }));
  return (
    <Card>
      <View className="items-center">
        <View className="rounded-2xl bg-white p-3">
          <QRCode value={link} size={180} />
        </View>
        <Text className="mt-3 text-[15px] font-semibold text-ink">{user.name}</Text>
        <Text className="mt-0.5 text-sm text-muted">Friends scan this in fracX to add you</Text>
      </View>
      <View className="mt-4">
        <Button variant="secondary" icon="share" title="Share my profile" onPress={share} />
      </View>
    </Card>
  );
}
