import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { parseFriendLink } from '@/core/sharing/friendLink';
import { Text } from '@/shared/components/Text';
import { Banner, Button, Empty } from '@/shared/components/ui';

/** Scan a friend's profile QR (Profile → Your QR) and open "Add person" with their email filled in. */
export default function ScanFriendScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState('');
  const done = useRef(false); // the scanner fires many times per second

  if (Platform.OS === 'web') return <Empty icon="qr-code" title="Scanning works in the phone app" body="On the web, add a friend by their email instead" action={{ label: 'Add a friend', onPress: () => router.replace('/friend/new') }} />;
  if (!permission) return <View className="flex-1 bg-canvas" />;
  if (!permission.granted) {
    return (
      <View className="flex-1 justify-center bg-canvas">
        <Empty icon="camera" title="Allow the camera to scan" body="SplitEase only uses it to read your friend’s QR code" action={{ label: 'Allow camera', onPress: requestPermission }} />
      </View>
    );
  }
  return (
    <View className="flex-1 bg-canvas">
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (done.current) return;
          const email = parseFriendLink(data);
          if (!email) return setError('That isn’t a SplitEase profile QR. Ask your friend to open Profile → Your QR.');
          done.current = true;
          router.replace({ pathname: '/friend/new', params: { email } });
        }}
      />
      <View className="p-4">
        {error ? <Banner ok={false} text={error} /> : <Text className="text-center text-sm text-muted">Point the camera at your friend’s profile QR</Text>}
        <View className="mt-3"><Button variant="secondary" title="Add by email instead" onPress={() => router.replace('/friend/new')} /></View>
      </View>
    </View>
  );
}
