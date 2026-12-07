// Adapted from BoardUI (MIT), components/application/app-shell/app-shell.tsx. See ./LICENSE-BoardUI.
import { useEffect, useState, type ReactNode } from 'react';
import { desktopDialogs } from '../components/ui';
import { Sidebar } from './Sidebar';
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog';
import { Toaster, toast } from './Toaster';
import { CommandPalette } from './CommandPalette';

/**
 * Desktop web frame (>= 1024px, signed in): sidebar beside the app's own Stack, which keeps its mobile
 * layout in a 720px column. Also owns the desktop overlays: confirm() dialog, notify() toasts and ⌘K.
 * Loaded lazily from components/DesktopShell.web.tsx.
 */
export default function Shell({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // ui.tsx confirm()/notify() route here while the shell is mounted; narrow web falls back to the browser's.
  useEffect(() => {
    desktopDialogs.confirm = (title, message) =>
      new Promise<boolean>((resolve) =>
        setRequest((prev) => {
          prev?.resolve(false); // a second confirm while one is open cancels the first
          return { title, message, resolve };
        }),
      );
    desktopDialogs.notify = toast;
    return () => {
      desktopDialogs.confirm = undefined;
      desktopDialogs.notify = undefined;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const answer = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };

  return (
    <div className="flex h-dvh w-full gap-4 overflow-hidden bg-canvas p-3">
      <Sidebar onSearch={() => setPaletteOpen(true)} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="mx-auto flex min-h-0 w-full max-w-[720px] flex-1 flex-col overflow-hidden rounded-2xl border border-line">{children}</div>
      </main>
      <ConfirmDialog request={request} onDone={answer} />
      <CommandPalette isOpen={paletteOpen} onOpenChange={setPaletteOpen} />
      <Toaster />
    </div>
  );
}
