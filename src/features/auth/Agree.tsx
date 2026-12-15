import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { useColors } from '@/shared/theme';
import { haptics } from '@/infrastructure/haptics';

/** The one agreement new accounts give (stored with its version on the account: auth.repo recordConsent). */
export function Agree({ value, nudge, onChange }: { value: boolean; nudge: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <Pressable onPress={() => { haptics.select(); onChange(!value); }} accessibilityRole="checkbox" accessibilityState={{ checked: value }} aria-checked={value}
      className="mb-3 mt-1 min-h-11 flex-row items-start gap-3 active:opacity-80">
      <View className="pt-0.5"><Icon name={value ? 'checkbox' : 'square'} filled={value} size={22} color={value ? c.brand : nudge ? '#e47a73' : c.muted} /></View>
      <Text className="flex-1 text-sm leading-5 text-muted">
        I’m 18 or older and agree to the{' '}
        <Text className="text-sm text-brand underline" accessibilityRole="link" onPress={() => router.push('/terms')}>Terms</Text> and the{' '}
        <Text className="text-sm text-brand underline" accessibilityRole="link" onPress={() => router.push('/privacy')}>Privacy policy</Text>
        {nudge && <Text className="text-sm text-owe">{'\n'}Tick the box to continue</Text>}
      </Text>
    </Pressable>
  );
}
