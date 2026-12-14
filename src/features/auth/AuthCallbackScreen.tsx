import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useStore } from '@/store';
import { parseSignInUrl } from '@/core/auth/recovery';
import { finishGoogleSignIn, recordConsent } from '@/infrastructure/supabase/repositories/auth.repo';
import { takeConsent, takeNext } from './returnTo';
import { Empty } from '@/shared/components/ui';

/**
 * Where Google sign-in comes back to (web, and Android's deep link): finishes it, then opens the app.
 * A sign-in link always wins over whatever was open before (the demo, another account).
 */
export default function AuthCallbackScreen() {
  const url = Linking.useLinkingURL();
  const hasSession = useStore((s) => !!s.session);
  const [error, setError] = useState('');
  const started = useRef(false);
  const link = parseSignInUrl(url);

  useEffect(() => {
    if (!url || !link || started.current) return; // StrictMode / re-render: use the link once
    started.current = true;
    finishGoogleSignIn(url).then(async () => {
      if (takeConsent()) await recordConsent();
      router.replace(takeNext() as never);
    }, (e: any) => setError(e?.message ?? 'Google sign-in didn’t finish'));
  }, [url, link]);

  if (error) return <View className="flex-1 bg-canvas"><Empty icon="alert-circle" title="Google sign-in didn’t work" body={error} action={{ label: 'Back to sign in', onPress: () => router.replace('/login') }} /></View>;
  if (url && !link) return <Redirect href={hasSession ? '/' : '/login'} />; // opened without a sign-in link
  return <View className="flex-1 bg-canvas"><Empty icon="hourglass" title="Signing you in…" /></View>;
}
