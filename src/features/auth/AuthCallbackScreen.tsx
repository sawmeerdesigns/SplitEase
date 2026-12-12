import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useStore } from '@/store';
import { finishGoogleSignIn } from '@/infrastructure/supabase/repositories/auth.repo';
import { Empty } from '@/shared/components/ui';

/** Where Google sign-in comes back to (web, and Android's deep link): finishes it, then opens the app. */
export default function AuthCallbackScreen() {
  const url = Linking.useLinkingURL();
  const hasSession = useStore((s) => !!s.session);
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (hasSession || !url || started.current) return; // StrictMode / re-render: use the link once
    started.current = true;
    finishGoogleSignIn(url).catch((e: any) => setError(e?.message ?? 'Google sign-in didn’t finish'));
  }, [url, hasSession]);

  if (hasSession) return <Redirect href="/" />;
  if (error) return <View className="flex-1 bg-canvas"><Empty icon="alert-circle" title="Google sign-in didn’t work" body={error} action={{ label: 'Back to sign in', onPress: () => router.replace('/login') }} /></View>;
  return <View className="flex-1 bg-canvas"><Empty icon="hourglass" title="Signing you in…" /></View>;
}
