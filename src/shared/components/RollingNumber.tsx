import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Text } from './Text';
import { SPRING, useMotion } from './motion';

const DIGITS = '0123456789';

/** One digit as a 0–9 strip in a one-digit window; a change rolls the strip to the new digit. */
function Digit({ d, size, className }: { d: number; size: number; className: string }) {
  const y = useSharedValue(-d * size);
  useEffect(() => { y.set(withSpring(-d * size, SPRING)); }, [d, size, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <View style={{ height: size, overflow: 'hidden' }}>
      <Animated.View style={style}>
        {[...DIGITS].map((n) => <Text key={n} className={className} style={{ height: size, lineHeight: size }}>{n}</Text>)}
      </Animated.View>
    </View>
  );
}

/**
 * A formatted figure ("Rs. 5,343.33") whose digits roll to their new value instead of swapping.
 * Digits are matched from the right, so units stay units when the figure gains a digit.
 * `size` is the line height in px; the class sets font, size and colour.
 */
export function RollingNumber({ value, size, className }: { value: string; size: number; className: string }) {
  const m = useMotion();
  if (m.reduced) {
    // Reduced motion: the new figure fades in over the old instead of rolling
    return <Animated.View key={value} entering={m.fade}><Text className={className} style={{ lineHeight: size }}>{value}</Text></Animated.View>;
  }
  const chars = [...value];
  return (
    <View className="flex-row" accessible accessibilityRole="text" accessibilityLabel={value}>
      {chars.map((c, i) => {
        const key = chars.length - i; // position from the right
        return DIGITS.includes(c)
          ? <Digit key={key} d={+c} size={size} className={className} />
          : <Text key={`${key}${c}`} className={className} style={{ height: size, lineHeight: size }}>{c}</Text>;
      })}
    </View>
  );
}
