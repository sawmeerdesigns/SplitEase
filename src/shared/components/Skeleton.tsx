import { useEffect } from 'react';
import { View } from 'react-native';
import { syncNow } from '@/infrastructure/supabase/repositories/sync.repo';
import { Empty } from './ui';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { useMotion } from './motion';

/** One grey block. All bones share the card radii and sizes of the real rows, so nothing shifts on load. */
function Bone({ className = '' }: { className?: string }) {
  return <View className={`bg-surface-2 ${className.includes('rounded') ? '' : 'rounded-md'} ${className}`} />;
}

/** Soft opacity breath while data is genuinely loading (held still under reduced motion). */
function Pulse({ children }: { children: React.ReactNode }) {
  const o = useSharedValue(1);
  const { reduced } = useMotion();
  useEffect(() => {
    o.value = reduced ? 0.7 : withRepeat(withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [o, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={style} accessibilityLabel="Loading" accessibilityRole="progressbar">{children}</Animated.View>;
}

/** Mirrors Home and Groups: a balance card, then group cards. */
export function GroupsSkeleton() {
  return (
    <Pulse>
      <View className="mb-3 rounded-xl bg-surface p-5">
        <Bone className="h-3 w-24" />
        <Bone className="mt-3 h-8 w-48" />
        <Bone className="mt-5 h-1.5 w-full rounded-full" />
        <View className="mt-3 flex-row justify-between"><Bone className="h-3 w-28" /><Bone className="h-3 w-24" /></View>
      </View>
      {[0, 1, 2].map((i) => (
        <View key={i} className="mb-3 rounded-xl bg-surface p-4">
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
        <View key={i} className="mb-3 flex-row items-center rounded-xl bg-surface p-4">
          <Bone className="h-10 w-10 rounded-full" />
          <View className="ml-3 flex-1"><Bone className="h-4 w-36" /><Bone className="mt-2 h-3 w-24" /></View>
          <Bone className="h-4 w-16" />
        </View>
      ))}
    </Pulse>
  );
}

/**
 * Mirrors the desktop tables (src/desktop/DataTable): one panel, a header line, then rows of the same 52px height
 * with an avatar, a line of text and a right-aligned figure. Use it in place of RowsSkeleton where the loaded
 * screen is a table, so nothing shifts when the rows arrive.
 */
export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Pulse>
      <View className="rounded-xl bg-surface px-3 pb-2 pt-4">
        <View className="mb-3 flex-row justify-between"><Bone className="h-3 w-20" /><Bone className="h-3 w-12" /></View>
        {Array.from({ length: rows }, (_, i) => (
          <View key={i} className="h-[52px] flex-row items-center">
            <Bone className="h-8 w-8 rounded-full" />
            <Bone className="ml-3 h-3.5 w-64" />
            <View className="flex-1" />
            <Bone className="h-3.5 w-24" />
          </View>
        ))}
      </View>
    </Pulse>
  );
}

/** Stand-in for a list until the first cloud pull lands: the matching skeleton, or a retry if it failed. */
export function FirstLoad({ state, skeleton, what }: { state: 'loading' | 'failed'; skeleton: React.ReactNode; what: string }) {
  return (
    <View className="flex-1 bg-canvas p-4">
      {state === 'loading' ? skeleton : (
        <Empty icon="cloud-offline" title="Can’t connect right now" body={`${what} will appear once we’re back online. We’ll keep trying`} action={{ label: 'Try again', onPress: () => void syncNow().catch(() => {}) }} />
      )}
    </View>
  );
}
