// https://docs.expo.dev/guides/using-eslint/
/* global __dirname */
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const fs = require('node:fs');

// Import rules from docs/architecture/folder-structure.md (Part 11). All errors.
// Boundaries are checked on the RESOLVED path (import/no-restricted-paths), so relative and '@/' imports are both caught,
// static and dynamic import() alike (when the specifier is a string literal). no-restricted-imports (packages) only sees
// static imports, so dynamic import() of packages is caught with no-restricted-syntax.
const FEATURES = fs.readdirSync(`${__dirname}/src/features`).filter((f) => fs.statSync(`${__dirname}/src/features/${f}`).isDirectory());
const SUPABASE = { group: ['@supabase/*'], message: 'Only infrastructure/supabase/ talks to Supabase (rule 11).' };
const DYNAMIC_SUPABASE = { selector: 'ImportExpression[source.value=/^@supabase\\//]', message: 'Only infrastructure/supabase/repositories/ talks to Supabase (rule 11), dynamic import() included.' };
// Rule 3 allowlist: core/ imports only core/ (relative or '@/core'); tests may also use node: built-ins.
const CORE_ONLY = /* regex source */ '^(?!\\.{1,2}/|@/core(?:/|$))';
const CORE_OR_NODE = '^(?!\\.{1,2}/|@/core(?:/|$)|node:)';
const coreRules = (allowed) => ({
  'no-restricted-imports': ['error', { patterns: [{ regex: allowed, message: 'core/ imports only core/ (rule 3); tests may also use node: built-ins.' }] }],
  'no-restricted-syntax': ['error',
    { selector: `ImportExpression[source.value=/${allowed.replace(/\//g, '\\/')}/]`, message: 'core/ imports only core/ (rule 3), dynamic import() included.' },
    { selector: "ImportExpression[source.type!='Literal']", message: 'core/ allows only string-literal dynamic import() (rule 3), so the target can be checked.' },
  ],
});

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['src/**'],
    // Resolve '@/' through tsconfig paths (expo's config resolves with node only, which skips '@/' imports).
    settings: { 'import/resolver': { typescript: true, node: true } },
    rules: {
      'import/no-restricted-paths': ['error', {
        zones: [
          // Rule 3: core/ imports nothing outside core/ (nor outside src/: package.json, global.css, …)
          { target: './src/core', from: './', except: ['./src/core'], message: 'core/ imports only core/ (rule 3).' },
          // Part 7: infrastructure never reaches up, and never imports UI
          { target: './src/infrastructure', from: ['./src/features', './src/app'], message: 'infrastructure/ must not import features or routes (Part 7).' },
          { target: './src/infrastructure', from: ['./src/shared/components', './src/desktop'], message: 'infrastructure/ never imports UI (Part 7).' },
          // Rules 5 and 12: from anywhere outside a feature (other features, desktop/, shared/, store/, app/, demo/, …), only its index.ts
          ...FEATURES.map((f) => ({
            target: ['./src/!(features)/**/*', './src/*', `./src/features/!(${f})/**/*`],
            from: `./src/features/${f}`, except: ['./index.ts'],
            message: 'Import a feature only through its index.ts (rules 5 and 12).',
          })),
          // Rule 5: features never import desktop/
          { target: './src/features', from: './src/desktop', message: 'Features never import desktop/ (rule 5).' },
          // Rule 11: only repositories/ use the client and the db() helper
          {
            target: ['./src/!(infrastructure)/**/*', './src/*', './src/infrastructure/!(supabase)/**/*', './src/infrastructure/supabase/*'],
            from: ['./src/infrastructure/supabase/client.ts', './src/infrastructure/supabase/repositories/db.ts'],
            message: 'Only infrastructure/supabase/repositories/ talks to Supabase (rule 11).',
          },
        ],
      }],
      // Rule 11: Supabase packages (client.ts, in infrastructure/supabase/, creates the client)
      'no-restricted-imports': ['error', { patterns: [SUPABASE] }],
      'no-restricted-syntax': ['error', DYNAMIC_SUPABASE],
    },
  },
  {
    files: ['src/infrastructure/supabase/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/infrastructure/supabase/repositories/**'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  // Rule 3: core/ is an allowlist (these replace the src/** package rules for core/, and cover @supabase too)
  { files: ['src/core/**'], rules: coreRules(CORE_ONLY) },
  { files: ['src/core/**/*.test.ts'], rules: coreRules(CORE_OR_NODE) },
]);
