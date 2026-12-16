import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useStore } from '@/store';
// eslint-disable-next-line import/no-restricted-paths -- follow-up: line ~41 calls supabase?.auth.signOut() inline; moving it into auth.repo needs a new function, a logic change
import { supabase } from '@/infrastructure/supabase/client';
import { setNewPassword, startRecovery } from '@/infrastructure/supabase/repositories/auth.repo';
import { parseRecoveryUrl } from '@/core/auth/recovery';
import { passwordProblem, PASSWORD_RULE } from '@/core/auth/password';
import { Text } from '@/shared/components/Text';
import { Banner, Button, Empty, Field, notify } from '@/shared/components/ui';
import { useHydrated } from '@/shared/hooks/useHydrated';
import { haptics } from '@/infrastructure/haptics';

/** Opened by the emailed reset link (fracx://reset-password#…): checks the link, then sets a new password. */
export default function ResetPasswordScreen() {
  const url = Linking.useLinkingURL();
  const hasSession = useStore((s) => !!s.session);
  const [result, setResult] = useState<{ url: string; error?: string } | null>(null);
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef<string | null>(null);
  const hydrated = useHydrated(); // the web pre-render can't see the link, so it shows the checking state
  const r = supabase ? parseRecoveryUrl(url) : null;

  useEffect(() => {
    if (!url || !r || r.kind === 'error' || started.current === url) return; // StrictMode / re-render: use a link once
    started.current = url;
    startRecovery(r).then(() => setResult({ url }), (e: any) => setResult({ url, error: e?.message ?? 'This reset link is not valid' }));
  }, [url, r]);

  const linkError = r?.kind === 'error' ? r.message : result?.url === url ? result.error : undefined;
  const state = !r ? 'none' : linkError ? 'failed' : result?.url === url ? 'ready' : 'checking';

  const save = async () => {
    setError('');
    const weak = passwordProblem(password);
    if (weak) { haptics.warn(); return setError(weak); }
    if (password !== again) { haptics.warn(); return setError('The two passwords don’t match'); }
    setBusy(true);
    try {
      await setNewPassword(password);
      if (!hasSession) await supabase?.auth.signOut(); // the recovery session was only for this
      haptics.success();
      notify('Password updated', hasSession ? 'Your new password is set.' : 'Sign in with your new password.');
      router.replace(hasSession ? '/' : '/login');
    } catch (e: any) {
      setError(e?.message ?? 'Could not update the password');
    } finally {
      setBusy(false);
    }
  };

  const toLogin = { label: hasSession ? 'Back to the app' : 'Back to sign in', onPress: () => router.replace(hasSession ? '/' : '/login') };
  if (!hydrated) return <View className="flex-1 bg-canvas"><Empty icon="hourglass" title="Checking your reset link" /></View>;
  if (!supabase) return <View className="flex-1 bg-canvas"><Empty icon="key" title="Password reset needs a cloud account" body="This build has no Supabase keys, so there are no passwords. The demo workspace needs none" action={toLogin} /></View>;
  if (state === 'checking') return <View className="flex-1 bg-canvas"><Empty icon="hourglass" title="Checking your reset link" /></View>;
  if (state === 'none') return <View className="flex-1 bg-canvas"><Empty icon="mail" title="Open the link from your email" body="Ask for a reset link on the sign-in screen, then open it on this device" action={toLogin} /></View>;
  if (state === 'failed') return <View className="flex-1 bg-canvas"><Empty icon="alert-circle" title="This reset link didn’t work" body={`${linkError}. Links expire after a while: ask for a new one`} action={toLogin} /></View>;

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-md p-4" keyboardShouldPersistTaps="handled">
      <Text className="mb-4 text-sm text-muted">Choose a new password for your fracX account.</Text>
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      <Text className="-mt-1.5 mb-3 text-xs leading-4 text-muted">{PASSWORD_RULE}</Text>
      <Field label="Repeat it" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" onSubmitEditing={save} />
      {!!error && <Banner ok={false} text={error} />}
      <View className="mt-2"><Button title="Set new password" pending={busy && 'Saving…'} onPress={save} /></View>
    </ScrollView>
  );
}
