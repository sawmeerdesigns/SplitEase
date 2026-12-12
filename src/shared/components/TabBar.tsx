import { type ComponentProps, useEffect, useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { router, type Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { Icon } from './icons';
import { haptics } from '@/infrastructure/haptics';

type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: string }> = {
  index: { label: 'Home', icon: 'home' },
  groups: { label: 'Groups', icon: 'people' },
  friends: { label: 'Friends', icon: 'person' },
  account: { label: 'Profile', icon: 'person-circle' },
};

/**
 * Floating bar: a pill with the four tabs, and a separate "+ Expense" pill. Tab screens keep pb-32 so their
 * last row clears it. Tapping the tab you are on emits tabPress, which useScrollToTop turns into "scroll to top".
 */
export function TabBar({ state, emitter, navigateToTab }: BarProps) {
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    // Android resizes the window for the keyboard, which would lift the bar onto it.
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (keyboard) return null;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 8 }} className="flex-row items-center px-3">
      <View className="flex-1 flex-row rounded-full border border-line bg-surface-2 p-1.5" accessibilityRole="tablist">
        {state.routes.map((route, i) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === i;
          const onPress = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) { haptics.select(); navigateToTab(route.key); }
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={tab.label}
              className={`h-[52px] flex-1 items-center justify-center rounded-full ${focused ? 'bg-line' : 'active:bg-surface'}`}
            >
              <Icon name={tab.icon} filled={focused} size={22} color={focused ? '#d4d4d4' : '#9b9b9b'} />
              <Text numberOfLines={1} className={`mt-0.5 text-[11px] font-semibold ${focused ? 'text-ink' : 'text-muted'}`}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        onPress={() => { haptics.tap(); router.push('/expense/add'); }}
        accessibilityRole="button"
        accessibilityLabel="Add expense"
        className="ml-2.5 h-16 flex-row items-center rounded-full bg-ink px-5 active:opacity-80"
      >
        <Icon name="add" filled size={24} color="#191919" />
        <Text className="ml-1 text-[15px] font-semibold text-canvas">Expense</Text>
      </Pressable>
    </View>
  );
}
