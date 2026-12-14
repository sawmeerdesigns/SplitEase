import { useState } from 'react';
import { Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORIES } from '@/core/categories/categories';
import type { Category, Group } from '@/core/types';
import { useColors, useThemed } from '@/shared/theme';
import { useHydrated } from '@/shared/hooks/useHydrated';

export const MUTED = '#aaa195';

/** One icon set (Ionicons outline), one stroke, muted by default. */
export function Icon({ name, size = 18, color = MUTED, filled }: { name: string; size?: number; color?: string; filled?: boolean }) {
  // Colours are given from the dark palette; useThemed swaps them for the same role in the theme in use
  const themed = useThemed();
  const hydrated = useHydrated();
  // The icon font's state differs between the web pre-render and the browser: an empty box of the same size until hydrated
  if (!hydrated) return <View style={{ width: size, height: size }} />;
  return <Ionicons name={(filled || name.startsWith('logo-') ? name : `${name}-outline`) as keyof typeof Ionicons.glyphMap} size={size} color={themed(color)} />;
}

export const GROUP_ICONS = ['home', 'airplane', 'compass', 'umbrella', 'restaurant', 'briefcase', 'car', 'football', 'gift', 'people'];
// Groups created before icons stored an emoji in the same column; show the closest icon.
const LEGACY: Record<string, string> = { '🏠': 'home', '✈️': 'airplane', '🏔️': 'compass', '🏖️': 'umbrella', '🍱': 'restaurant', '🎉': 'gift', '💼': 'briefcase', '🚗': 'car', '⚽': 'football', '👥': 'people' };
export const groupIcon = (v: string) => (GROUP_ICONS.includes(v) ? v : LEGACY[v] ?? 'people');

/**
 * Square tile with the group's photo, else its icon, neutral like CategoryTile (brand blue is the only accent;
 * green/red mean money). `tag` names it for a shared element transition into the group's own header (native).
 */
export function GroupTile({ group, size = 48, tag }: { group: Pick<Group, 'emoji' | 'photo'>; size?: number; tag?: string }) {
  // The uri that failed (expired signed URL, offline, deleted file): the icon until a pull brings a new one.
  const [failed, setFailed] = useState<string>();
  const shared = Platform.OS === 'web' ? undefined : tag;
  const c = useColors();
  // Inline styles: NativeWind doesn't style reanimated's animated components
  const style = { width: size, height: size, borderRadius: size * 0.28, backgroundColor: c['surface-2'] };
  if (group.photo && group.photo !== failed) {
    return <Animated.Image sharedTransitionTag={shared} source={{ uri: group.photo }} onError={() => setFailed(group.photo!)} style={style} />;
  }
  return (
    <Animated.View sharedTransitionTag={shared} style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon name={groupIcon(group.emoji)} size={size * 0.46} color="#faf9f7" />
    </Animated.View>
  );
}

export function CategoryTile({ category, size = 40 }: { category: Category; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28 }} className="items-center justify-center bg-surface-2">
      <Icon name={CATEGORIES[category].icon} size={size * 0.45} />
    </View>
  );
}
