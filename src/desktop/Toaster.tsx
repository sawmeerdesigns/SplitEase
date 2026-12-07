// Adapted from BoardUI (MIT), components/base/toast/toast.tsx (store) and
// components/base/notification/notification.tsx (card). See ./LICENSE-BoardUI.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from '../components/icons';
import { FOCUS } from './Sidebar';

interface Toast { id: number; title: string; message: string; error: boolean }

/* -------------------------------------------------------------------- store */

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
const remove = (id: number) => {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
};

// ponytail: notify() has no severity argument, so errors are told apart by their wording; add one to notify() if this misfires.
const ERROR = /couldn|failed|needed|undone|not attached|signed out/i;
const LIMIT = 3;

/** The desktop face of ui.tsx notify(): a toast. Errors stay until closed; the rest leave after 5s. */
export function toast(title: string, message = '') {
  toasts = [...toasts, { id: nextId++, title, message, error: ERROR.test(title) }].slice(-LIMIT);
  emit();
}

/* ------------------------------------------------------------------ toaster */

function Card({ t, paused }: { t: Toast; paused: boolean }) {
  const [shown, setShown] = useState(false);
  // Fade in after mount (CSS transition, no motion library).
  useEffect(() => {
    const f = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(f);
  }, []);
  useEffect(() => {
    if (t.error || paused) return;
    const timer = setTimeout(() => remove(t.id), 5000);
    return () => clearTimeout(timer);
  }, [t, paused]);
  return (
    <div
      role={t.error ? 'alert' : 'status'}
      className={`relative flex w-full items-start gap-3 rounded-2xl border border-line bg-surface p-4 pr-11 transition-all duration-200 ${shown ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'}`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${t.error ? 'bg-owe/10' : 'bg-owed/10'}`}>
        <Icon name={t.error ? 'alert-circle' : 'checkmark-circle'} filled size={20} color={t.error ? '#ff5577' : '#22c55e'} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-medium text-ink">{t.title}</p>
        {!!t.message && <p className="whitespace-pre-line text-sm text-muted">{t.message}</p>}
      </div>
      <button type="button" aria-label="Close" onClick={() => remove(t.id)} className={`absolute right-3 top-3 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-surface-2 ${FOCUS}`}>
        <Icon name="close" filled size={16} />
      </button>
    </div>
  );
}

/** Bottom-right stack. Countdowns pause while the pointer or focus is inside, so nobody loses a toast mid-read. */
export function Toaster() {
  const items = useSyncExternalStore(subscribe, () => toasts, () => toasts);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // A toast removed from under the pointer fires no leave/blur: an emptied stack resets, or the next toast starts paused.
  if (!items.length && (hovered || focused)) {
    setHovered(false);
    setFocused(false);
  }
  return (
    <section
      aria-label="Notifications"
      className="fixed bottom-4 right-4 z-50 flex w-[360px] flex-col gap-2"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
    >
      {items.map((t) => <Card key={t.id} t={t} paused={hovered || focused} />)}
    </section>
  );
}
