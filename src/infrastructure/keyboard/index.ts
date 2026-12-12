import { useKeyboardState } from 'react-native-keyboard-controller';

/**
 * Keyboard insets from the OS itself, frame by frame on the keyboard's own curve (iOS and Android).
 * The web has its own file: the library does nothing there.
 */
export { KeyboardProvider, KeyboardStickyView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';

/** Whether the software keyboard is up. */
export const useKeyboardOpen = () => useKeyboardState((s) => s.isVisible);
