import { useMemo } from 'react';
import Animated, {
  FadeIn, FadeInDown, FadeOut, FadingTransition, LinearTransition, ReduceMotion, useReducedMotion, ZoomIn,
} from 'react-native-reanimated';
import { cssInterop } from 'nativewind';

/**
 * One spring for everything a finger moves or flips (drags, toggles, presses, layout shifts):
 * quick, with a hint of give, then still. Damping ratio 0.7.
 */
export const SPRING = { stiffness: 400, damping: 28, mass: 1 } as const;

/** Rows cascade in this far apart; past the first screenful they just appear. */
const STAGGER = 40;
const STAGGERED = 12;

/**
 * Motion vocabulary, swapped for plain fades when the system asks for reduced motion: nothing slides,
 * zooms or rolls then, but changes still cross-fade so they read as changes, not jumps.
 * (Reanimated would otherwise skip these entirely under reduced motion: `Never` keeps the fades.)
 */
const FADE_IN = FadeIn.duration(150).reduceMotion(ReduceMotion.Never);
const FADE_OUT = FadeOut.duration(150).reduceMotion(ReduceMotion.Never);

export function useMotion() {
  const reduced = useReducedMotion();
  return useMemo(() => ({
    reduced,
    /** A list row arriving: rises into place, 40ms after the one above it. */
    enter: (index = 0) => reduced ? FADE_IN : index >= STAGGERED ? undefined : FadeInDown.delay(index * STAGGER).springify().stiffness(SPRING.stiffness).damping(SPRING.damping),
    /** A list row leaving. */
    exit: reduced ? FADE_OUT : FadeOut.duration(150),
    /** Rows around an added or removed one slide to their new place. */
    layout: reduced ? FadingTransition.duration(150).reduceMotion(ReduceMotion.Never) : LinearTransition.springify().stiffness(SPRING.stiffness).damping(SPRING.damping),
    /** Something small appearing in response to a tap (a tick, a badge). */
    pop: reduced ? FADE_IN : ZoomIn.springify().stiffness(SPRING.stiffness).damping(SPRING.damping),
    /** A plain cross-fade in, for content that swaps in place. */
    fade: FADE_IN,
  }), [reduced]);
}

/** Animated.FlatList (rows that slide when one is removed) takes the same classes as FlatList. */
cssInterop(Animated.FlatList, { className: 'style', contentContainerClassName: 'contentContainerStyle' });
