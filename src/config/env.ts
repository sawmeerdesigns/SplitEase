// Every EXPO_PUBLIC_* variable the app reads, in one place. Expo inlines these at build time
// (they're public: never put a secret in an EXPO_PUBLIC_* variable). See .env.example.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const LLM_ASSIST = process.env.EXPO_PUBLIC_LLM_ASSIST;
export const AI_SESSION_LOG = process.env.EXPO_PUBLIC_AI_SESSION_LOG;
/** Public web address of the deployed web app (e.g. the Vercel URL). Share links point here: /s/<token>. */
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, '');
