import { useEffect } from 'react';
import { View } from 'react-native';
import { syncNow } from '@/infrastructure/supabase/repositories/sync.repo';
import { Empty } from './ui';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';

/** One grey block. All bones share the card radii and sizes of the real rows, so nothing shifts on load. */
function Bone({ className = '' }: { className?: string }) {
  return <View className={`bg-surface-2 ${className.includes('rounded') ? '' : 'rounded-md'} ${className}`} />;
}

/** Soft opacity breath while data is genuinely loading. */
function Pulse({ children }: { children: React.ReactNode }) {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={style} accessibilityLabel="Loading" accessibilityRole="progressbar">{children}</Animated.View>;
}

/** Mirrors GroupsScreen: balance card, new-group button, group cards. */
export function GroupsSkeleton() {
  return (
    <Pulse>
      <View className="mb-3 rounded-2xl border border-line bg-surface p-5">
        <Bone className="h-3 w-24" />
        <Bone className="mt-3 h-8 w-48" />
        <Bone className="mt-5 h-1.5 w-full rounded-full" />
        <View className="mt-3 flex-row justify-between"><Bone className="h-3 w-28" /><Bone className="h-3 w-24" /></View>
      </View>
      <Bone className="mb-6 h-12 w-full rounded-full bg-surface" />
      {[0, 1, 2].map((i) => (
        <View key={i} className="mb-3 rounded-2xl border border-line bg-surface p-4">
          <View className="flex-row items-center">
            <Bone className="h-12 w-12 rounded-xl" />
            <View className="ml-3 flex-1"><Bone className="h-4 w-32" /><Bone className="mt-2 h-3 w-40" /></View>
          </View>
          <Bone className="mt-4 h-3 w-48" />
        </View>
      ))}
    </Pulse>
  );
}

/** Mirrors a list of avatar rows (Friends, Activity). */
export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Pulse>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} className="mb-3 flex-row items-center rounded-2xl border border-line bg-surface p-4">
          <Bone className="h-10 w-10 rounded-full" />
          <View className="ml-3 flex-1"><Bone className="h-4 w-36" /><Bone className="mt-2 h-3 w-24" /></View>
          <Bone className="h-4 w-16" />
        </View>
      ))}
    </Pulse>
  );
}

/** Stand-in for a list until the first cloud pull lands: the matching skeleton, or a retry if it failed. */
export function FirstLoad({ state, skeleton, what }: { state: 'loading' | 'failed'; skeleton: React.ReactNode; what: string }) {
  return (
    <View className="flex-1 bg-canvas p-4">
      {state === 'loading' ? skeleton : (
        <Empty icon="cloud-offline" title="Couldn’t reach the server" body={`${what} will show here once SplitEase syncs. It keeps retrying on its own`} action={{ label: 'Try again', onPress: () => void syncNow().catch(() => {}) }} />
      )}
    </View>
  );
}
