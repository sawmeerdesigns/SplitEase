import { lazy, Suspense, type ReactNode } from 'react';
import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { useStore } from '../store';
import { useDesktop } from '../utils/useDesktop';

// Its own chunk: phones and narrow windows never download react-aria. If it fails to load (offline,
// stale deploy), fall back to the plain app instead of losing the whole tree.
const Shell = lazy(() => import('../desktop/Shell').catch(() => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> })));

const BARE = new Set(['/login', '/reset-password']);

/** Wide, signed-in web windows get the sidebar shell; everything else renders `children` untouched. */
export function DesktopShell({ children }: { children: ReactNode }) {
  const desktop = useDesktop();
  const signedIn = useStore((s) => !!s.session);
  const path = usePathname();
  if (!desktop || !signedIn || BARE.has(path)) return children;
  return (
    <Suspense fallback={<View className="flex-1 bg-canvas" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
