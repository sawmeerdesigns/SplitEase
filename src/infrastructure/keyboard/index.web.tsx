import { type ReactNode, useEffect, useState } from 'react';
import { ScrollView, View, type ScrollViewProps, type ViewProps } from 'react-native';

/**
 * Mobile browsers don't shrink the page for the keyboard, they shrink the visual viewport. The part of the
 * page now under the keyboard is the gap between the layout viewport's bottom and the visual one's.
 * Pinch zoom also moves the visual viewport, so only an unzoomed one counts as a keyboard.
 */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    const update = () => setInset(vv.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
  }, []);
  return inset;
}

/** A browser address bar collapsing changes the viewport by less than this; a keyboard by far more. */
export const useKeyboardOpen = () => useKeyboardInset() > 120;

export const KeyboardProvider = ({ children }: { children: ReactNode }) => children;

export function KeyboardStickyView({ style, offset, ...props }: ViewProps & { offset?: { closed?: number; opened?: number } }) {
  const inset = useKeyboardInset();
  const y = inset > 120 ? -inset + (offset?.opened ?? 0) : (offset?.closed ?? 0);
  return <View {...props} style={[style, { transform: [{ translateY: y }] }]} />;
}

/** The browser already scrolls the focused field into view; this keeps the same props as native. */
export function KeyboardAwareScrollView({ bottomOffset: _, ...props }: ScrollViewProps & { bottomOffset?: number }) {
  return <ScrollView {...props} />;
}
