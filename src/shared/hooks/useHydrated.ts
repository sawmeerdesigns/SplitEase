import { useSyncExternalStore } from 'react';

const never = () => () => {};

/**
 * False while React hydrates a pre-rendered web page (and in the pre-render itself), true after. Anything sized
 * from the window renders as the pre-render did until then, so the page matches and isn't thrown away.
 */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);
