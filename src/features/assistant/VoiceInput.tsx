import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';

/**
 * Tap, say the expense, tap again (or pause). Uses the phone's own
 * speech recognition; the words land in the text box so they can be corrected before "Read it".
 */
export function VoiceInput({ onText, onDone }: { onText: (t: string) => void; onDone: (t: string) => void }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const last = useRef('');

  useSpeechRecognitionEvent('start', () => setListening(true));
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    if (last.current) onDone(last.current);
  });
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results[0]?.transcript ?? '';
    last.current = t;
    onText(t);
  });
  useSpeechRecognitionEvent('error', (e) => {
    setListening(false);
    if (e.error !== 'aborted' && e.error !== 'no-speech') setError(e.error === 'not-allowed' ? 'Allow the microphone and speech recognition in Settings' : 'Couldn’t hear that. Try again, or type it.');
  });

  const toggle = async () => {
    setError('');
    if (listening) return ExpoSpeechRecognitionModule.stop();
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) return setError('Speech recognition isn’t available on this device. Type it instead.');
    const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!p.granted) return setError('Allow the microphone and speech recognition in Settings');
    last.current = '';
    ExpoSpeechRecognitionModule.start({ lang: 'en-US', interimResults: true, addsPunctuation: true });
  };

  return (
    <View className="items-center">
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={listening ? 'Stop listening' : 'Describe it by voice'}
        className={`h-16 w-16 items-center justify-center rounded-full ${listening ? 'bg-owe' : 'bg-ink'} active:opacity-80`}
      >
        <Icon name={listening ? 'stop' : 'mic'} filled size={28} color={listening ? '#ffffff' : '#090909'} />
      </Pressable>
      <Text className={`mt-2 text-xs ${error ? 'text-owe' : 'text-muted'}`}>{error || (listening ? 'Listening… tap to finish' : 'Tap and say it')}</Text>
    </View>
  );
}
