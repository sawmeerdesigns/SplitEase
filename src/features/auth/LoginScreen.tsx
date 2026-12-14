import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, type TextInputInstance, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useStore } from '@/store';
// eslint-disable-next-line import/no-restricted-paths -- follow-up: only checks whether Supabase is configured (supabase !== null); needs an isConfigured() in a repository, a logic change
import { supabase } from '@/infrastructure/supabase/client';
import { recordConsent, requestPasswordReset, signIn, signInWithGoogle } from '@/infrastructure/supabase/repositories/auth.repo';
import { Icon } from '@/shared/components/icons';
import { useColors } from '@/shared/theme';
import { rememberConsent, rememberNext, safeNext } from './returnTo';
import { Text } from '@/shared/components/Text';
import { Logo } from '@/shared/components/Logo';
import { Button, Field } from '@/shared/components/ui';
import { haptics } from '@/infrastructure/haptics';

export default function LoginScreen() {
  const loginDemo = useStore((s) => s.loginDemo);
  // The website's "Sign up" opens /login?mode=up
  // …and a page that needs an account (a receipt on a share link) opens /login?next=/b/…, so sign-in returns there
  const params = useLocalSearchParams<{ mode?: string; next?: string }>();
  const next = safeNext(params.next) ?? '/';
  const [agreed, setAgreed] = useState(false);
  // Tried to continue without ticking the box: from Google (hint under its button too) or the email form
  const [nudge, setNudge] = useState<false | 'google' | 'email'>(false);
  const [mode, setMode] = useState<'in' | 'up'>(params.mode === 'up' ? 'up' : 'in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setErrorText] = useState('');
  // A shown problem gets a soft warning buzz; clearing it doesn't
  const setError = (m: string) => { if (m) haptics.warn(); setErrorText(m); };
  const [info, setInfo] = useState('');

  const submit = async () => {
    setError('');
    // Autofill and the iOS keyboard can add a trailing space; validate what is actually sent.
    const mail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(mail)) return setError('Enter a valid email address');
    if (password.length < 6) return setError('Use at least 6 characters for the password');
    if (mode === 'up' && !agreed) { haptics.warn(); return setNudge('email'); }
    if (!supabase) return setError('Cloud sign-in needs Supabase keys in .env, see the README. The demo workspace works meanwhile');
    setBusy(true);
    try {
      await signIn(mail, password, mode === 'up', name.trim());
      router.replace(next as never);
    } catch (e: any) {
      setError(e?.message ?? 'Sign in failed');
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    setError('');
    setInfo('');
    const mail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(mail)) return setError('Enter your account email above, then tap “Forgot password?”');
    if (!supabase) return setError('Password reset needs Supabase keys in .env, see the README');
    setBusy(true);
    try {
      await requestPasswordReset(mail);
      setInfo('If an account uses that email, a reset link is on its way. Open it on this device to choose a new password.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not send the reset email');
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError('');
    // Google makes an account on first use, so it needs the same agreement as Create account
    if (!agreed) { haptics.warn(); return setNudge('google'); }
    if (!supabase) return setError('Google sign-in needs Supabase keys in .env, see the README');
    setBusy(true);
    rememberNext(next);
    rememberConsent(true);
    try {
      if (await signInWithGoogle()) {
        rememberConsent(false);
        await recordConsent();
        router.replace(next as never);
      }
      else if (Platform.OS !== 'web') setBusy(false); // closed the sheet; web is leaving for Google
    } catch (e: any) {
      setError(e?.message ?? 'Google sign-in failed');
      setBusy(false);
    }
  };

  const demo = () => {
    loginDemo();
    router.replace('/');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="flex-grow justify-center px-6 py-12" keyboardShouldPersistTaps="handled">
        <View className="mx-auto w-full max-w-md">
          <View className="mb-10">
            {/* The fracX mark and name, as on the app icon */}
            <View className="mb-6 flex-row items-center gap-2.5">
              <Logo size={40} />
              <Text className="text-xl font-semibold tracking-tight text-ink">fracX</Text>
            </View>
            <Text className="text-[40px] font-semibold leading-[44px] tracking-tighter text-ink">Shared costs,{'\n'}settled fairly</Text>
            <Text className="mt-3 text-base leading-6 text-muted">fracX keeps a running ledger with your flatmates, trips and friends, down to the last paisa</Text>
          </View>

          <View className="rounded-xl bg-surface p-5">
            <Text className="mb-4 text-[17px] font-semibold text-ink">{mode === 'in' ? 'Sign in' : 'Create an account'}</Text>
            <Button variant="secondary" icon="logo-google" title="Continue with Google" disabled={busy} onPress={google} />
            {nudge === 'google' && !agreed && <Text className="mt-2 text-center text-sm text-owe">Tick the agreement below the password to continue with Google</Text>}
            <Text className="my-4 text-center text-xs text-muted">or with email</Text>
            {mode === 'up' && <Field label="Name" value={name} onChangeText={setName} placeholder="Your name" autoComplete="name" returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} />}
            <Field ref={emailRef} label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
            <Field ref={passwordRef} label="Password" value={password} onChangeText={setPassword} placeholder="••••••••" secureTextEntry autoComplete="password" returnKeyType="go" onSubmitEditing={submit} />
            {/* Below the fields, before either way in: Create account and Continue with Google both need it */}
            <Agree value={agreed} nudge={!!nudge && !agreed} onChange={(v) => { setAgreed(v); setNudge(false); }} />
            {!!error && <Text className="mb-3 text-sm text-owe">{error}</Text>}
            {!!info && <Text className="mb-3 text-sm text-owed">{info}</Text>}
            <View className="mt-1"><Button title={mode === 'in' ? 'Sign in' : 'Create account'} pending={busy && (mode === 'in' ? 'Signing in…' : 'Creating account…')} onPress={submit} /></View>
            <Pressable onPress={() => { haptics.select(); setMode(mode === 'in' ? 'up' : 'in'); }} accessibilityRole="button" className="mt-3 h-11 justify-center active:opacity-80">
              <Text className="text-center text-sm text-brand">{mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}</Text>
            </Pressable>
            {mode === 'in' && (
              <Pressable onPress={() => { haptics.tap(); forgot(); }} disabled={busy} accessibilityRole="button" className="h-11 justify-center active:opacity-80">
                <Text className="text-center text-sm text-muted">Forgot password?</Text>
              </Pressable>
            )}
          </View>

          <View className="mt-6"><Button variant="secondary" title="Explore the demo workspace" onPress={demo} /></View>
          <Text className="mt-2 text-center text-xs text-muted">Sample groups and balances, stored only on this device</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** The one agreement new accounts give (stored with its version on the account: auth.repo recordConsent). */
function Agree({ value, nudge, onChange }: { value: boolean; nudge: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <Pressable onPress={() => { haptics.select(); onChange(!value); }} accessibilityRole="checkbox" accessibilityState={{ checked: value }}
      className="mb-3 mt-1 min-h-11 flex-row items-start gap-3 active:opacity-80">
      <View className="pt-0.5"><Icon name={value ? 'checkbox' : 'square'} filled={value} size={22} color={value ? c.brand : nudge ? '#e47a73' : c.muted} /></View>
      <Text className="flex-1 text-sm leading-5 text-muted">
        I’m 18 or older and agree to the{' '}
        <Text className="text-sm text-brand" accessibilityRole="link" onPress={() => router.push('/terms')}>Terms</Text> and the{' '}
        <Text className="text-sm text-brand" accessibilityRole="link" onPress={() => router.push('/privacy')}>Privacy policy</Text>
        {nudge && <Text className="text-sm text-owe">{'\n'}Tick the box to continue</Text>}
      </Text>
    </Pressable>
  );
}
