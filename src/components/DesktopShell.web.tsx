import { lazy, Suspense, type ReactNode } from 'react';
import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { useStore } from '@/store';
import { useDesktop, markShellFailed } from '@/shared/hooks/useDesktop.web'; // same module Metro picks for ../utils/useDesktop on web

// Its own chunk: phones and narrow windows never download react-aria. If it fails to load (offline,
// stale deploy), markShellFailed() flips useDesktop() off so the mobile layout (with its tab bar) takes over.
const Shell = lazy(() =>
  import('@/desktop/Shell').catch(() => {
    markShellFailed();
    return { default: ({ children }: { children: ReactNode }) => <>{children}</> };
  }),
);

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
