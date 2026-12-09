// https://docs.expo.dev/guides/using-eslint/
/* global __dirname */
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const fs = require('node:fs');

// Import rules from docs/architecture/folder-structure.md (Part 11). Errors since Phase 6.
// Boundaries are checked on the RESOLVED path (import/no-restricted-paths), so relative and '@/' imports are both caught.
const FEATURES = fs.readdirSync(`${__dirname}/src/features`).filter((f) => fs.statSync(`${__dirname}/src/features/${f}`).isDirectory());
const featureIndexes = (skip) => FEATURES.filter((f) => f !== skip).map((f) => `./${f}/index.ts`);
const SUPABASE_PACKAGES = { group: ['@supabase/*'], message: 'Only infrastructure/supabase/ talks to Supabase (rule 11).' };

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
          // Rule 3: core/ imports nothing outside core/
          { target: './src/core', from: './src', except: ['./core'], message: 'core/ imports nothing outside core/ (rule 3).' },
          // Part 7: infrastructure never reaches up, and never imports UI
          { target: './src/infrastructure', from: ['./src/features', './src/app'], message: 'infrastructure/ must not import features or routes (Part 7).' },
          { target: './src/infrastructure', from: ['./src/shared/components', './src/desktop'], message: 'infrastructure/ never imports UI (Part 7).' },
          // Rule 12: other features only through their index.ts
          ...FEATURES.map((f) => ({ target: `./src/features/${f}`, from: './src/features', except: [`./${f}`, ...featureIndexes(f)], message: 'Import other features through their index.ts (rule 12).' })),
          // Rule 5: features never import desktop/; desktop/ uses a feature's index.ts only
          { target: './src/features', from: './src/desktop', message: 'Features never import desktop/ (rule 5).' },
          { target: './src/desktop', from: './src/features', except: featureIndexes(), message: 'desktop/ imports a feature only through its index.ts (rule 5).' },
          // Rule 11: only infrastructure/supabase/ uses the client
          { target: ['./src/!(infrastructure)/**/*', './src/infrastructure/!(supabase)/**/*'], from: './src/infrastructure/supabase/client.ts', message: 'Only infrastructure/supabase/repositories/ talks to Supabase (rule 11).' },
        ],
      }],
      // Rule 11: Supabase packages
      'no-restricted-imports': ['error', { patterns: [SUPABASE_PACKAGES] }],
    },
  },
  {
    files: ['src/infrastructure/supabase/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  // Rule 3: core/ stays pure TypeScript (packages), and uses relative imports
  {
    files: ['src/core/**'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['react', 'react-*', 'react-native', 'react-native-*', 'expo', 'expo-*', 'zustand', '@react-native-async-storage/*'],
            message: 'core/ must stay pure TypeScript (rule 3).' },
          SUPABASE_PACKAGES,
          { group: ['@/*'], message: 'Inside core/ use relative imports; core/ imports nothing outside core/ (rule 3).' },
        ],
      }],
      // no-restricted-imports and no-restricted-paths don't check dynamic import(): packages, '@/' and paths leaving core/
      'no-restricted-syntax': ['error',
        { selector: 'ImportExpression[source.value=/^[^.]/]', message: 'core/ imports nothing outside core/ (rule 3), dynamic import() included.' },
        { selector: 'ImportExpression[source.value=/^(\\.\\.\\/){2,}/]', message: 'core/ imports nothing outside core/ (rule 3), dynamic import() included.' },
      ],
    },
  },
]);
