// node:test resolve hook (module.registerHooks) for app modules that import React Native / Expo / Supabase: those
// resolve to ./stubs.mjs, and extensionless or '@/' imports inside src/ to .ts/.tsx. Register it, then import dynamically.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '..') + '/';
const STUB = pathToFileURL(path.join(here, 'stubs.mjs')).href;
const PACKAGES = new Set(['react-native', 'expo-linking', 'expo-web-browser', '@react-native-async-storage/async-storage']);
export function resolve(spec, ctx, next) {
  if (PACKAGES.has(spec)) return { url: STUB, shortCircuit: true };
  // '@/x' is the tsconfig alias for src/x (see tsconfig.json "paths"); relative specifiers only inside src/.
  if (spec.startsWith('@/') || (spec.startsWith('.') && ctx.parentURL?.startsWith(pathToFileURL(SRC).href))) {
    const base = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec);
    if (base.endsWith('/infrastructure/supabase/client') || base.endsWith('/components/ui')) return { url: STUB, shortCircuit: true };
    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) if (/\.(ts|tsx|mjs)$/.test(c) && existsSync(c)) return { url: pathToFileURL(c).href, shortCircuit: true };
  }
  return next(spec, ctx);
}
