// Optional: turn an expense description into structured JSON with a FREE OpenAI-compatible model
// (Groq free tier, Google Gemini's OpenAI endpoint, OpenRouter ":free" models, or self-hosted Ollama).
// Configure with function secrets only (never in the app):
//   supabase secrets set LLM_BASE_URL=https://api.groq.com/openai/v1 LLM_API_KEY=... LLM_MODEL=llama-3.1-8b-instant
// Unconfigured, or on any error, it answers { source: 'unconfigured' | 'error' } and the app keeps its
// offline parser's result. The app re-validates every field and recomputes all amounts itself.
// Deploy: supabase functions deploy parse-expense   (JWT verification stays on: signed-in users only)

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void };

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: CORS });
const CURRENCIES = ['NPR', 'INR', 'USD', 'EUR', 'GBP'];

const SYSTEM = `You extract one shared expense from a short description. Reply with ONLY a JSON object with exactly these keys:
title (string, max 60 chars, e.g. "Lunch"), amount (integer in MINOR units, e.g. Rs. 1,200 -> 120000, or null if not stated),
currency ("NPR"|"INR"|"USD"|"EUR"|"GBP" or null; "Rs" means the default currency given), category ("food"|"groceries"|"transport"|"travel"|"rent"|"utilities"|"entertainment"|"shopping"|"health"|"general"),
date ("YYYY-MM-DD", resolve words like "yesterday" against today's date given), payer ("me" for the writer, a name as written, or null if not stated),
participants (array of names as written, never the writer), includesMe (boolean: does the writer share the cost),
unnamedCount (integer: people mentioned without a name, e.g. "two friends" -> 2), splitMethod ("equal"|"shares"|"exact"),
shares (array of {name, value}: name is "me" or a name; value = portions for "shares", minor units for "exact"; [] for "equal"),
groupHint (string like "roommates" or a group name, or null), missing (array of {field, message}; field is one of "amount","payer","participants","names","shares","group","currency").
Never invent people or amounts that are not in the text.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const base = Deno.env.get('LLM_BASE_URL')?.replace(/\/+$/, '');
  const key = Deno.env.get('LLM_API_KEY') ?? '';
  const model = Deno.env.get('LLM_MODEL');
  if (!base || !model) return reply({ source: 'unconfigured' });
  let host = '';
  try { host = new URL(base).hostname; } catch { return reply({ source: 'unconfigured', message: 'LLM_BASE_URL is not a URL' }); }
  if (/anthropic|claude/i.test(host)) return reply({ source: 'unconfigured', message: 'Only free OpenAI-compatible providers are supported' });

  let body: { text?: unknown; today?: unknown; defaultCurrency?: unknown };
  try { body = await req.json(); } catch { return reply({ error: 'invalid JSON' }, 400); }
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
  const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const cur = CURRENCIES.includes(body.defaultCurrency as string) ? body.defaultCurrency : 'NPR';
  if (!text) return reply({ error: 'text is required' }, 400);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({
        model, temperature: 0, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Today is ${today}. Default currency: ${cur}.\nDescription: ${JSON.stringify(text)}` }],
      }),
    });
    if (!res.ok) return reply({ source: 'error', message: `provider answered ${res.status}` });
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.length > 20000) return reply({ source: 'error', message: 'no content' });
    const json = content.replace(/^```(?:json)?\s*|\s*```$/g, '');
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.title !== 'string') return reply({ source: 'error', message: 'unexpected shape' });
    return reply({ source: 'llm', parsed }); // the app validates every field (validateParsedExpense) before use
  } catch (e) {
    return reply({ source: 'error', message: e instanceof Error ? e.message : 'failed' });
  } finally {
    clearTimeout(timer);
  }
});
