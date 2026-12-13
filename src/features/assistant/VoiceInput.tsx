import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SILENCE_MS, startListening, type VoiceSession } from '@/infrastructure/voice';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { haptics } from '@/infrastructure/haptics';

// ponytail: English only; pass the user's locale here once Nepali (ne-NP) is verified on devices.
const LOCALE = 'en-US';
// A pause this long after the last new word ends listening, so no second tap is needed.

type State = 'idle' | 'preparing' | 'listening' | 'done' | 'error';

const HINT: Record<Exclude<State, 'error'>, string> = {
  idle: 'Tap and say it, e.g. “momo five hundred with Ram, I paid”',
  preparing: 'Getting the microphone ready…',
  listening: 'Listening… pause or tap to finish',
  done: 'Got it. Fix the text below if needed, or tap to say it again',
};

/**
 * Tap, say the expense, then pause or tap again. Speech is recognised on this device only (see docs/VOICE.md);
 * the words land in the text box live, so they can be corrected, and nothing is added until "Confirm and add".
 * `hints` (friends' and groups' names) help the recognizer spell them right.
 */
export function VoiceInput({ onText, onDone, hints = [] }: { onText: (t: string) => void; onDone: (t: string) => void; hints?: string[] }) {
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState('');
  const session = useRef<VoiceSession | null>(null);
  const busy = useRef(false); // set synchronously, so a double tap can't start two sessions
  const last = useRef('');
  const failed = useRef(false);
  const mounted = useRef(true);
  const silence = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cbs = useRef({ onText, onDone });
  useEffect(() => {
    cbs.current = { onText, onDone };
  });
  const clearSilence = () => {
    if (silence.current) clearTimeout(silence.current);
    silence.current = null;
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearSilence();
      session.current?.cancel();
    };
  }, []);

  const toggle = async () => {
    haptics.tap();
    if (session.current) {
      clearSilence();
      return session.current.stop();
    }
    if (busy.current) return;
    busy.current = true;
    last.current = '';
    failed.current = false;
    setError('');
    setState('preparing');
    const r = await startListening(LOCALE, {
      onStart: () => setState('listening'),
      onText: (t) => {
        last.current = t;
        cbs.current.onText(t);
        clearSilence();
        silence.current = setTimeout(() => session.current?.stop(), SILENCE_MS);
      },
      onError: (m) => {
        failed.current = true;
        haptics.error();
        setError(m);
        setState('error');
      },
      onEnd: () => {
        clearSilence();
        session.current = null;
        busy.current = false;
        if (failed.current) return;
        setState(last.current ? 'done' : 'idle');
        if (last.current) cbs.current.onDone(last.current);
      },
    }, hints);
    if (!r.ok) {
      busy.current = false;
      if (!mounted.current) return;
      haptics.error();
      setError(r.reason);
      return setState('error');
    }
    if (!mounted.current) return r.session.cancel();
    session.current = r.session;
  };

  const listening = state === 'listening';
  return (
    <View className="items-center">
      <Pressable
        onPress={toggle}
        disabled={state === 'preparing'}
        accessibilityRole="button"
        accessibilityLabel={listening ? 'Stop listening' : 'Describe it by voice'}
        accessibilityState={{ busy: state === 'preparing' }}
        className={`h-16 w-16 items-center justify-center rounded-full ${listening ? 'bg-owe' : 'bg-ink'} active:opacity-80 ${state === 'preparing' ? 'opacity-60' : ''}`}
      >
        <Icon name={listening ? 'stop' : 'mic'} filled size={28} color={listening ? '#faf9f7' : '#121110'} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" className={`mt-3 text-center text-[13px] ${error ? 'text-owe' : 'text-muted'}`}>
        {state === 'error' ? error : HINT[state]}
      </Text>
      <Text className="mt-1 text-center text-[13px] text-muted">Speech is recognised on this device. No audio leaves it.</Text>
    </View>
  );
}
