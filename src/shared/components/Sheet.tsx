import type { ReactNode } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { Text } from './Text';
import { IconButton } from './ui';

/**
 * A titled sheet over the current screen: a page sheet on phones, a centred dialog (480 wide) on desktop,
 * where a full-width sheet would push its controls a screen apart. `footer` stays pinned under the scroll.
 */
export function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  const desktop = useDesktop();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  return (
    <Modal visible transparent={desktop} animationType={reducedMotion || desktop ? 'fade' : 'slide'} presentationStyle={desktop ? undefined : 'pageSheet'} onRequestClose={onClose}>
      <View className={desktop ? 'flex-1 items-center justify-center bg-black/60 p-6' : 'flex-1 bg-canvas'}>
        <View className={desktop ? 'max-h-[85%] w-full max-w-[480px] rounded-2xl bg-canvas pb-4' : 'flex-1'} style={desktop ? undefined : { paddingBottom: Math.max(insets.bottom, 12) }}>
          <View className="h-14 flex-row items-center px-2">
            <Text className="ml-2 flex-1 text-[20px] font-semibold text-ink" numberOfLines={1}>{title}</Text>
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView style={{ flexGrow: desktop ? 0 : 1, flexShrink: 1 }} contentContainerClassName="px-4 pb-4" keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer && <View className="px-4 pt-2">{footer}</View>}
        </View>
      </View>
    </Modal>
  );
}
