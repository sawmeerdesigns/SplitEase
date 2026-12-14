// Adapted from BoardUI (MIT), components/base/toast/toast.tsx (store). See ./LICENSE-BoardUI.
// The toast list behind ui.tsx notify() on desktop web; rendered by ./Toaster.

export interface Toast { id: number; title: string; message: string; error: boolean }

let list: Toast[] = [];
export const toasts = () => list;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
export const remove = (id: number) => {
  list = list.filter((t) => t.id !== id);
  emit();
};

// ponytail: ui.tsx notify() has no severity argument, so its errors are told apart by wording; toast() callers pass `error` explicitly.
const ERROR = /couldn|failed|needed|undone|not attached|signed out/i;
const LIMIT = 3;

/** The desktop face of ui.tsx notify(): a toast. Errors stay until closed; the rest leave after 5s. */
export function toast(title: string, message = '', error?: boolean) {
  const isError = error ?? ERROR.test(title);
  // An error takes back the confirmations still showing ("removed" then "couldn't be removed"), as phones show only the newest
  list = [...(isError ? list.filter((t) => t.error) : list), { id: nextId++, title, message, error: isError }];
  // Over the limit: the oldest non-error goes first; sticky errors leave only when closed (or all are errors).
  while (list.length > LIMIT) {
    const i = list.findIndex((t) => !t.error);
    list = list.filter((_, j) => j !== (i === -1 ? 0 : i));
  }
  emit();
}

/** Drops every toast (the shell unmounting: sign-out, narrow window). */
export function clearToasts() {
  list = [];
  emit();
}
