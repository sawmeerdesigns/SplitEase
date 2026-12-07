import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { Icon } from './icons';

function IconButton({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} className="h-10 w-10 items-center justify-center rounded-full active:bg-surface">
      <Icon name={icon} size={22} color="#ffffff" />
    </Pressable>
  );
}

/**
 * The one top app bar for every screen: back (when there's somewhere to go), title, search.
 * `children` replaces the title, e.g. the search field on the search screen.
 */
export function AppBar({ title, onBack, search = true, children }: { title?: string; onBack?: () => void; search?: boolean; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top }} className="border-b border-surface bg-canvas">
      <View className="h-14 flex-row items-center px-2">
        {onBack ? <IconButton icon="chevron-back" label="Back" onPress={onBack} /> : <View className="w-2" />}
        <View className={`flex-1 ${onBack ? 'ml-1' : 'ml-2'} ${search ? '' : 'mr-2'}`}>
          {children ?? <Text numberOfLines={1} className="text-[20px] font-semibold tracking-tight text-ink">{title}</Text>}
        </View>
        {search && <IconButton icon="search" label="Search" onPress={() => router.push('/search')} />}
      </View>
    </View>
  );
}

// Screens where search would throw away a half-filled form, plus search itself.
const NO_SEARCH = new Set(['expense/add', 'settle', 'group/new', 'friend/new', 'search']);
const TAB_ROOTS = new Set(['index', 'friends', 'activity', 'account', 'add']);

interface HeaderProps { navigation: { goBack(): void }; route: { name: string }; options: { title?: string }; back?: unknown }

/** `header` for both the Stack and the Tabs navigators, so every screen gets the same bar. */
export function appHeader({ navigation, route, options, back }: HeaderProps) {
  // A detail page opened directly (web reload, deep link) has no history: back goes home instead.
  const onBack = back ? () => navigation.goBack() : TAB_ROOTS.has(route.name) ? undefined : () => router.replace('/');
  return <AppBar title={options.title ?? ''} onBack={onBack} search={!NO_SEARCH.has(route.name)} />;
}
