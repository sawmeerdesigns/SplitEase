import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { startListening, type VoiceSession } from '@/infrastructure/voice';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';

// ponytail: English only; pass the user's locale here once Nepali (ne-NP) is verified on devices.
const LOCALE = 'en-US';

type State = 'idle' | 'preparing' | 'listening' | 'done' | 'error';

const HINT: Record<Exclude<State, 'error'>, string> = {
  idle: 'Tap and say it',
  preparing: 'Getting the microphone ready…',
  listening: 'Listening… tap to finish',
  done: 'Got it. Tap to say it again',
};

/**
 * Tap, say the expense, tap again (or pause). Speech is recognised on this device only (see docs/VOICE.md);
 * the words land in the text box live, so they can be corrected, and nothing is added until "Confirm and add".
 */
export function VoiceInput({ onText, onDone }: { onText: (t: string) => void; onDone: (t: string) => void }) {
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState('');
  const session = useRef<VoiceSession | null>(null);
  const busy = useRef(false); // set synchronously, so a double tap can't start two sessions
  const last = useRef('');
  const failed = useRef(false);
  const mounted = useRef(true);
  const cbs = useRef({ onText, onDone });
  useEffect(() => {
    cbs.current = { onText, onDone };
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.current?.cancel();
    };
  }, []);

  const toggle = async () => {
    if (session.current) return session.current.stop();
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
      },
      onError: (m) => {
        failed.current = true;
        setError(m);
        setState('error');
      },
      onEnd: () => {
        session.current = null;
        busy.current = false;
        if (failed.current) return;
        setState(last.current ? 'done' : 'idle');
        if (last.current) cbs.current.onDone(last.current);
      },
    });
    if (!r.ok) {
      busy.current = false;
      if (!mounted.current) return;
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
        <Icon name={listening ? 'stop' : 'mic'} filled size={28} color={listening ? '#ffffff' : '#090909'} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" className={`mt-2 text-center text-xs ${error ? 'text-owe' : 'text-muted'}`}>
        {state === 'error' ? error : HINT[state]}
      </Text>
      <Text className="mt-1 text-center text-xs text-muted">Speech is recognised on this device. No audio leaves it.</Text>
    </View>
  );
}
