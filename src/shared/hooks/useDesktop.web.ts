import { useSyncExternalStore } from 'react';
import { useWindowDimensions } from 'react-native';
import { useHydrated } from './useHydrated';

/** Wide web windows get the desktop shell (sidebar, dialogs, ⌘K). Below this the mobile tree renders untouched. */
export const DESKTOP_MIN_WIDTH = 1024;

// If the shell chunk fails to load (offline, stale deploy), the whole session falls back to the mobile
// layout, tab bar and AppBar bell/search included, rather than a desktop frame with no navigation.
let shellFailed = false;
const listeners = new Set<() => void>();
export function markShellFailed() {
  shellFailed = true;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const failed = () => shellFailed;

export const useDesktop = () => {
  const wide = useWindowDimensions().width >= DESKTOP_MIN_WIDTH;
  const shellBroken = useSyncExternalStore(subscribe, failed, failed);
  const hydrated = useHydrated(); // pre-rendered pages are the phone layout
  return wide && !shellBroken && hydrated;
};
