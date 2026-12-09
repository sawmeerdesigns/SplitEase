import type { ReactNode } from 'react';

/** Native: no desktop shell. The web build swaps in DesktopShell.web.tsx. */
export function DesktopShell({ children }: { children: ReactNode }) {
  return children;
}
