import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { markShellFailed } from '../hooks/useDesktop.web'; // same module Metro picks for ../utils/useDesktop on web

// The desktop screen views live in the same lazy chunk as the shell (src/desktop/Shell re-exports them), so they
// cost no extra download: they only render while useDesktop() is true, i.e. once the shell chunk has loaded.
type Views = typeof import('@/desktop/Shell');

function view<K extends 'ActivityTable' | 'LedgerTable' | 'StatCards' | 'Dashboard' | 'AccountSettings' | 'Dropzone' | 'DateInput'>(name: K) {
  type P = Views[K] extends ComponentType<infer Q> ? Q : never;
  const L = lazy<ComponentType<P>>(() =>
    import('@/desktop/Shell').then(
      (m) => ({ default: m[name] as ComponentType<P> }),
      () => {
        markShellFailed(); // flips useDesktop() off: the screen falls back to its mobile layout
        return { default: () => null };
      },
    ),
  );
  // Own boundary: suspending must not blank the whole shell above it.
  return function DesktopView(p: P): ReactNode {
    return <Suspense fallback={null}><L {...(p as P & object)} /></Suspense>;
  };
}

export const ActivityTable = view('ActivityTable');
export const LedgerTable = view('LedgerTable');
export const StatCards = view('StatCards');
export const Dashboard = view('Dashboard');
export const AccountSettings = view('AccountSettings');
export const Dropzone = view('Dropzone');
export const DateInput = view('DateInput');
