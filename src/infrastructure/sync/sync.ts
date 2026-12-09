import { AppState } from 'react-native';
import { useStore } from '@/store';
import { syncNow } from '@/infrastructure/supabase/repositories/sync.repo';

// ---------- Triggers: after local edits (debounced), on app start, on foreground, retry on failure ----------

let timer: ReturnType<typeof setTimeout> | undefined;
export function scheduleSync(delay = 1500) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const s = useStore.getState();
    if (s.session?.mode === 'demo') s.runRecurring(); // cloud runs it inside doSync, after the pull
    if (s.session?.mode !== 'cloud') return;
    syncNow().catch((e) => {
      console.warn('sync failed, retrying in 30s', e);
      scheduleSync(30000);
    });
  }, delay);
}

useStore.subscribe((s, prev) => {
  if (s.session?.mode === 'cloud' && s.dirty !== prev.dirty && s.dirty.length) scheduleSync();
});
AppState.addEventListener('change', (state) => state === 'active' && scheduleSync(0));
