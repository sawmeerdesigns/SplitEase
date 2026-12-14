import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useMe, useUser } from '@/store';
import { deleteAccount } from '@/infrastructure/supabase/repositories/auth.repo';
import { Text } from '@/shared/components/Text';
import { Banner, Button, Field } from '@/shared/components/ui';

/** Typing the name is the last check: it can't be done by a stray tap (Settings asks to confirm first). */
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** /delete-account: opened from Settings after "Delete your account?" is confirmed. */
export default function DeleteAccountScreen() {
  const me = useUser(useMe());
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = me?.name ?? '';
  const ready = !!name && same(typed, name);

  const go = async () => {
    setError('');
    setBusy(true);
    try {
      await deleteAccount();
      router.replace('/login');
    } catch (e: any) {
      setError(e?.message ? `Your account wasn’t deleted: ${e.message}` : 'Your account wasn’t deleted. Check your connection and try again.');
      setBusy(false);
    }
  };

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-xl p-5 pb-16" keyboardShouldPersistTaps="handled">
      <Text className="text-[22px] font-semibold text-ink">Delete your account</Text>
      <Text className="mt-3 text-[15px] leading-6 text-muted">
        Your sign-in, profile, profile picture, payment QR, notifications and share links are removed, and you’re signed out on this device.
        Expenses, payments and comments you share with others stay for them, under “Deleted user”, so their balances stay right. This can’t be undone.
      </Text>
      <View className="mt-6">
        <Field label={`Type your name, ${name}, to confirm`} value={typed} onChangeText={setTyped}
          autoCapitalize="words" autoCorrect={false} returnKeyType="done" onSubmitEditing={() => ready && !busy && go()} />
      </View>
      {!!error && <Banner ok={false} text={error} />}
      <View className="mt-2"><Button variant="danger" title="Delete my account" disabled={!ready} pending={busy && 'Deleting…'} onPress={go} /></View>
    </ScrollView>
  );
}
