import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from '@/config/env';

const url = SUPABASE_URL;
const key = SUPABASE_KEY;

/**
 * Every request gives up after a while, so a stalled connection on bad mobile data can't hang sync forever.
 * Photo uploads get longer. A caller's own abort signal still works alongside.
 */
const timedFetch: typeof fetch = (input, init) => {
  const ctrl = new AbortController();
  const ms = String(input).includes('/storage/v1/') ? 120_000 : 30_000;
  const timer = setTimeout(() => ctrl.abort(), ms);
  init?.signal?.addEventListener('abort', () => ctrl.abort());
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer));
};

/** null when no keys are configured (the app then runs demo/offline only), and in the web build's page pre-render. */
export const supabase = url && key && typeof window !== 'undefined'
  ? createClient(url, key, { global: { fetch: timedFetch }, auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } })
  : null;
