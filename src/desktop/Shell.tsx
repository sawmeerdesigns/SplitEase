// Adapted from BoardUI (MIT), components/application/app-shell/app-shell.tsx. See ./LICENSE-BoardUI.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { desktopDialogs } from '@/shared/components/ui';
import { useStore } from '@/store';
import { Sidebar, TopBar } from './Sidebar';
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog';
import { Toaster } from './Toaster';
import { toast, clearToasts } from './toasts';
import { CommandPalette } from './CommandPalette';
import { FACE } from '@/infrastructure/fonts';

/**
 * Plain DOM elements here (and in react-aria's portalled dialogs) don't get the app Text's Manrope face or its
 * tabular figures. Each face is its own family, so the weight classes pick the family and reset the weight
 * (a kept weight would be faked bold on top). Mounted with the shell, so it never touches the mobile layout.
 */
const DOM_FONT = `body{font-family:${FACE['400']},system-ui,sans-serif;font-variant-numeric:tabular-nums}
body .font-medium{font-family:${FACE['500']},system-ui,sans-serif;font-weight:400}
body .font-semibold{font-family:${FACE['600']},system-ui,sans-serif;font-weight:400}
body .font-bold{font-family:${FACE['700']},system-ui,sans-serif;font-weight:400}`;

/**
 * Desktop web frame (>= 1024px, signed in): sidebar beside the app's own Stack, full width. Also owns the desktop overlays: confirm() dialog, notify() toasts and ⌘K.
 * Loaded lazily from shared/components/DesktopShell.web.tsx.
 */
export default function Shell({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const pending = useRef<ConfirmRequest | null>(null); // the open confirm, readable from handlers and cleanup
  const [paletteOpen, setPaletteOpen] = useState(false);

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
      <style>{DOM_FONT}</style>
      <Sidebar />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar onSearch={() => setPaletteOpen(true)} />
        {/* Full width, so empty states centre on the page; forms cap their own width (KeyboardScreen) */}
        <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-xl">{children}</div>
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
