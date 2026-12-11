// eslint-disable-next-line import/no-restricted-paths -- follow-up: this file makes 3 Supabase calls (functions.invoke parse-expense, 2x ai_expense_sessions insert); move them into repositories/assistant.repo.ts
import { supabase } from '@/infrastructure/supabase/client';
import { useStore } from '@/store';
import { parseExpenseText, validateParsedExpense, type ParsedExpense } from '@/core/parsing/expenseParser';
import type { Currency } from '@/core/types';
import { AI_SESSION_LOG, LLM_ASSIST } from '@/config/env';

/**
 * Default: the offline, deterministic parser (free, no key, no network).
 * Optional: if EXPO_PUBLIC_LLM_ASSIST=1 and you're signed in to a cloud account, ask the parse-expense
 * Edge Function (a free OpenAI-compatible model configured in its secrets). Any failure, or an answer
 * that doesn't validate, falls back to the offline result. The app never holds a provider key.
 */
export async function parseDescription(text: string, opts: { defaultCurrency: Currency; knownNames: string[]; knownGroups?: string[]; now?: Date }):
  Promise<{ parsed: ParsedExpense; source: 'local' | 'llm'; note?: string }> {
  const local = parseExpenseText(text, opts);
  const cloud = useStore.getState().session?.mode === 'cloud';
  if (!supabase || !cloud || LLM_ASSIST !== '1') return { parsed: local, source: 'local' };
  try {
    const now = opts.now ?? new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    // Only the typed text goes out: never the friends list.
    const { data, error } = await supabase.functions.invoke('parse-expense', { body: { text, today, defaultCurrency: opts.defaultCurrency } });
    if (error || data?.source !== 'llm') return { parsed: local, source: 'local', note: data?.source === 'unconfigured' ? undefined : 'The online helper didn’t answer, so the offline parser was used.' };
    const v = validateParsedExpense(data.parsed);
    return v ? { parsed: v, source: 'llm' } : { parsed: local, source: 'local', note: 'The online helper’s answer didn’t check out, so the offline parser was used.' };
  } catch {
    return { parsed: local, source: 'local', note: 'The online helper couldn’t be reached, so the offline parser was used.' };
  }
}

/** Optional log of your own assistant sessions (EXPO_PUBLIC_AI_SESSION_LOG=1, cloud only). Best effort, never blocks. */
export async function logAssistantSession(text: string, source: 'local' | 'llm', parsed: ParsedExpense, outcome: 'confirmed' | 'edited' | 'cancelled', expenseId?: string) {
  if (!supabase || useStore.getState().session?.mode !== 'cloud' || AI_SESSION_LOG !== '1' || !text.trim()) return;
  const row = { input_text: text.trim().slice(0, 1000), source, parsed, outcome };
  // The expense may not have synced yet (its row is needed for the link): fall back to logging without it.
  const first = await supabase.from('ai_expense_sessions').insert({ ...row, expense_id: expenseId ?? null });
  if (first.error && expenseId) await supabase.from('ai_expense_sessions').insert({ ...row, expense_id: null });
}
