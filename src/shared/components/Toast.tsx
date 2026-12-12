import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useMotion } from './motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { Icon } from './icons';
import { desktopDialogs } from './ui';
import { haptics } from '@/infrastructure/haptics';

type Kind = 'success' | 'error';
interface Item { id: number; title: string; message: string; kind: Kind }

let current: Item | null = null;
let nextId = 1;
const listeners = new Set<(t: Item | null) => void>();
const show = (t: Item | null) => { current = t; listeners.forEach((l) => l(t)); };

/**
 * Short confirmation after a core action (added, updated, settled, deleted) or a failure.
 * Desktop web uses the shell's toasts; phones and narrow web show one banner at the top (newest wins).
 */
export function toast(title: string, kind: Kind = 'success', message = '') {
  // Finished tasks get the stronger "done" tap; failures the error buzz
  if (kind === 'error') haptics.error(); else haptics.success();
  if (Platform.OS === 'web' && desktopDialogs.notify) return desktopDialogs.notify(title, message, kind === 'error');
  show({ id: nextId++, title, message, kind });
}

/** Mount once, above the navigator (root layout). */
export function ToastHost() {
  const m = useMotion();
  const insets = useSafeAreaInsets();
  const [t, setT] = useState<Item | null>(current);
  useEffect(() => {
    listeners.add(setT);
    return () => { listeners.delete(setT); };
  }, []);
  useEffect(() => {
    if (!t) return;
    // Errors stay longer so they can be read; tap to dismiss either.
    const timer = setTimeout(() => { if (current?.id === t.id) show(null); }, t.kind === 'error' ? 5000 : 2500);
    return () => clearTimeout(timer);
  }, [t]);
  if (!t) return null;
  const error = t.kind === 'error';
  return (
    <View pointerEvents="box-none" className="absolute left-0 right-0 items-center px-4" style={{ top: insets.top + 8 }}>
      <Animated.View key={t.id} entering={m.reduced ? m.fade : FadeInUp.springify().damping(16).stiffness(220)} exiting={m.reduced ? m.exit : FadeOutUp.duration(150)} className="w-full max-w-md">
        <Pressable onPress={() => show(null)} accessibilityRole="alert" accessibilityLiveRegion="polite"
          className={`min-h-12 flex-row items-center rounded-2xl border px-3.5 py-2.5 ${error ? 'border-owe bg-owe-soft' : 'border-owed bg-owed-soft'}`}>
          <Icon name={error ? 'alert-circle' : 'checkmark-circle'} filled size={22} color={error ? '#be524b' : '#4f9768'} />
          <View className="ml-2.5 flex-1">
            <Text className="text-[15px] font-medium text-ink">{t.title}</Text>
            {!!t.message && <Text className="mt-0.5 text-[13px] text-muted">{t.message}</Text>}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}
