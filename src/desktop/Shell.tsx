// Adapted from BoardUI (MIT), components/application/app-shell/app-shell.tsx. See ./LICENSE-BoardUI.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'expo-router';
import { desktopDialogs } from '@/shared/components/ui';
import { useStore } from '@/store';
import { Sidebar, TopBar } from './Sidebar';
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog';
import { Toaster } from './Toaster';
import { toast, clearToasts } from './toasts';
import { CommandPalette } from './CommandPalette';
import { isWideRoute } from './layout';

/**
 * Desktop web frame (>= 1024px, signed in): sidebar beside the app's own Stack: a 1100px column for routes
 * with a desktop layout (./layout), 720px for screens that keep their mobile layout. Also owns the desktop overlays: confirm() dialog, notify() toasts and ⌘K.
 * Loaded lazily from shared/components/DesktopShell.web.tsx.
 */
export default function Shell({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const pending = useRef<ConfirmRequest | null>(null); // the open confirm, readable from handlers and cleanup
  const [paletteOpen, setPaletteOpen] = useState(false);
  const wide = isWideRoute(usePathname());

  const answer = (ok: boolean) => {
    pending.current?.resolve(ok);
    pending.current = null;
    setRequest(null);
  };

  // ui.tsx confirm()/notify() route here while the shell is mounted; narrow web falls back to the browser's.
  useEffect(() => {
    const unregister = () => {
      desktopDialogs.confirm = undefined;
      desktopDialogs.notify = undefined;
    };
    desktopDialogs.confirm = (title, message) =>
      new Promise<boolean>((resolve) => {
        pending.current?.resolve(false); // a second confirm while one is open cancels the first
        pending.current = { title, message, resolve };
        setRequest(pending.current);
      });
    desktopDialogs.notify = toast;
    // Store updates are synchronous, so a sign-out (e.g. sync's forced logout) unregisters before its own
    // notify() call: that message then goes to window.alert instead of a toast that is about to unmount.
    const unsub = useStore.subscribe((s) => { if (!s.session) unregister(); });
    return () => {
      unsub();
      unregister();
      pending.current?.resolve(false); // unmounted mid-confirm (resized narrow, signed out): the caller sees Cancel
      pending.current = null;
      clearToasts(); // nothing stale greets the next sign-in
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!pending.current) setPaletteOpen((o) => !o); // a confirm asks for an answer first
      }
    };
    // Capture phase: react-native-web's TextInput stops keydown propagation, so a bubbling listener
    // would never see ⌘K from a form field.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div className="flex h-dvh w-full gap-4 overflow-hidden bg-canvas p-3">
      <Sidebar />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar onSearch={() => setPaletteOpen(true)} />
        <div className={`mx-auto flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl ${wide ? 'max-w-[1100px]' : 'max-w-[720px]'}`}>{children}</div>
      </main>
      <ConfirmDialog request={request} onDone={answer} />
      <CommandPalette isOpen={paletteOpen} onOpenChange={setPaletteOpen} />
      <Toaster />
    </div>
  );
}

// Desktop screen views, loaded through shared/components/DesktopViews.web.tsx from this same chunk.
export { ActivityTable } from './ActivityTable';
export { LedgerTable } from './LedgerTable';
export { StatCards } from './StatCards';
export { Dashboard } from './Dashboard';
export { AccountSettings } from './AccountSettings';
export { Dropzone, DateInput } from './Dropzone';
