#!/usr/bin/env bash
# Builds the web app into dist/ against the PRODUCTION Supabase project (.env.production).
# Usage: npm run build:production          Guide: docs/MULTI-PLATFORM-BUILD-GUIDE.md (section 7)
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/production-env.mjs npx expo export -p web --clear

host="$(node -e 'const {parseEnv}=require("node:util");console.log(new URL(parseEnv(require("node:fs").readFileSync(".env.production","utf8")).EXPO_PUBLIC_SUPABASE_URL).host)')"
grep -rqF "$host" dist/_expo || { echo "✖ dist/ does not contain $host. Do not deploy it." >&2; exit 1; }
echo "✔ dist/ built for $host. Preview: npx serve dist -s"
