import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { useStore } from '@/store';
import { consentNeeded, recordConsent } from '@/infrastructure/supabase/repositories/auth.repo';
import { Text } from '@/shared/components/Text';
import { Button } from '@/shared/components/ui';
import { Agree } from './Agree';

/**
 * Accounts made before the terms existed (or before they changed) agree once, the first time the app opens
 * signed in. Asked over the app, not instead of it: the ledger stays put underneath.
 */
export function ConsentPrompt() {
  const userId = useStore((s) => (s.session?.mode === 'cloud' ? s.session.userId : null));
  // Which account the prompt is for: switching accounts never carries an old answer over
  const [shownFor, setShownFor] = useState<string | null>(null);
  const show = !!userId && shownFor === userId;
  const setShow = (v: boolean) => setShownFor(v ? userId : null);
  const path = usePathname();
  const [agreed, setAgreed] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    // A moment's wait: a sign-up that just agreed is still saving that agreement
    const t = setTimeout(() => { consentNeeded().then((need) => setShownFor(need ? userId : null), () => {}); }, 2500);
    return () => clearTimeout(t);
  }, [userId]);

  // Stepping aside while its Terms or Privacy link is open, so they can be read; back brings it again
  if (!show || path === '/terms' || path === '/privacy') return null;
  const go = async () => {
    if (!agreed) return setNudge(true);
    setBusy(true);
    await recordConsent();
    setBusy(false);
    setShow(false);
  };
  return (
    <View className="absolute inset-0 z-50 items-center justify-center bg-canvas/90 p-5" accessibilityViewIsModal>
      <View className="w-full max-w-md rounded-xl bg-surface p-5">
        <Text accessibilityRole="header" className="text-[17px] font-semibold text-ink">fracX has terms now</Text>
        <Text className="mb-4 mt-2 text-sm leading-5 text-muted">
          There’s a privacy policy and terms of use. They say what fracX keeps about you and who can see it. Please read and agree to keep using your account.
        </Text>
        <Agree value={agreed} nudge={nudge && !agreed} onChange={(v) => { setAgreed(v); setNudge(false); }} />
        <Button title="Continue" pending={busy && 'Saving…'} onPress={go} />
      </View>
    </View>
  );
}
