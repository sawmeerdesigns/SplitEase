import { supabase } from '../client';

export const db = () => {
  if (!supabase) throw new Error('Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env');
  return supabase;
};
export const check = <T,>({ data, error }: { data: T; error: unknown }) => {
  if (error) throw error;
  return data;
};
