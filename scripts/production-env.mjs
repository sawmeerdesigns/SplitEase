// Runs a command with the PRODUCTION Supabase settings, and refuses if they point at a dev/local backend.
//
//   node scripts/production-env.mjs <command> [args...]   load .env.production, check it, run the command
//   node scripts/production-env.mjs                       load .env.production and check it only
//   node scripts/production-env.mjs --from-env [cmd...]   check the variables already in the environment (Vercel)
//
// Why: in production mode Expo CLI loads .env.production AND THEN .env, and a variable already in the shell always
// wins (https://docs.expo.dev/guides/environment-variables/, @expo/env loadEnvFiles). Our .env is the local Docker
// backend, so a missing .env.production would silently ship 127.0.0.1. Here .env.production is the only source:
// inherited EXPO_PUBLIC_* are dropped, the file's are passed in, and EXPO_NO_DOTENV=1 stops Expo reading any .env file
// (that also reaches the Gradle/Xcode bundling step, which inherits this environment). The key is never printed.
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';

const ENV_FILE = new URL('../.env.production', import.meta.url); // project root, whatever the cwd
const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[::1?\]$|\[f[cd])|\.local$/i;

/** Returns what is wrong with these production settings (empty = ok). Never includes the key itself. */
export function productionEnvProblems(env) {
  const problems = [];
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = (env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.EXPO_PUBLIC_SUPABASE_ANON_KEY)?.trim();
  if (!url) problems.push('EXPO_PUBLIC_SUPABASE_URL is missing.');
  else {
    let parsed;
    try { parsed = new URL(url); } catch { problems.push(`EXPO_PUBLIC_SUPABASE_URL is not a URL: ${url}`); }
    if (parsed && parsed.protocol !== 'https:') problems.push(`EXPO_PUBLIC_SUPABASE_URL must be https:// (got ${url}).`);
    if (parsed && PRIVATE_HOST.test(parsed.hostname)) problems.push(`EXPO_PUBLIC_SUPABASE_URL points at a local/private address (${parsed.hostname}), not the hosted project.`);
  }
  if (!key) problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing.');
  else if (key.startsWith('sb_secret_') || /service_role/.test(jwtPayload(key))) {
    problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is a SECRET/service_role key. Use the publishable (sb_publishable_…) key; anything EXPO_PUBLIC_ ships inside the app.');
  }
  return problems;
}

function jwtPayload(key) {
  try { return Buffer.from(key.split('.')[1] ?? '', 'base64url').toString(); } catch { return ''; }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const fromEnv = args[0] === '--from-env';
  if (fromEnv) args.shift();

  let vars;
  if (fromEnv) {
    vars = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('EXPO_PUBLIC_')));
  } else {
    if (!existsSync(ENV_FILE)) {
      console.error('✖ .env.production not found. Production builds only read that file (never .env, which is the local Docker backend).\n'
        + '  Create it from the template and fill in the hosted project (Supabase → Project Settings → API Keys):\n'
        + '    cp .env.example .env.production\n'
        + '  See docs/MULTI-PLATFORM-BUILD-GUIDE.md, section 3.');
      process.exit(1);
    }
    vars = Object.fromEntries(Object.entries(parseEnv(readFileSync(ENV_FILE, 'utf8'))).filter(([k]) => k.startsWith('EXPO_PUBLIC_')));
  }

  const problems = productionEnvProblems(vars);
  if (problems.length) {
    console.error(`✖ Refusing to build for production (${fromEnv ? 'environment' : '.env.production'}):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`✔ Production backend: ${new URL(vars.EXPO_PUBLIC_SUPABASE_URL).host} (key set, not shown)`);
  if (!args.length) process.exit(0);

  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('EXPO_PUBLIC_')));
  const result = spawnSync(args[0], args.slice(1), { stdio: 'inherit', env: { ...env, ...vars, EXPO_NO_DOTENV: '1' } });
  process.exit(result.status ?? 1);
}
