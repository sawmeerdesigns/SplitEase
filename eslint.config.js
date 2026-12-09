// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Import rules from docs/architecture/folder-structure.md (Part 11). "warn" during the move (Phases 1–5).
const LEVEL = 'warn';

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  // Rule 3: core/ stays pure, and imports only core/ (relative)
  {
    files: ['src/core/**'],
    rules: {
      'no-restricted-imports': [LEVEL, {
        patterns: [
          { group: ['react', 'react-*', 'react-native', 'react-native-*', 'expo', 'expo-*', '@supabase/*', 'zustand', '@react-native-async-storage/*'],
            message: 'core/ must stay pure TypeScript (rule 3).' },
          { group: ['@/*'], message: 'Inside core/ use relative imports; core/ imports nothing outside core/ (rule 3).' },
          { regex: '^(\\.\\./){2,}', message: 'core/ imports nothing outside core/ (rule 3).' },
        ],
      }],
    },
  },
  // Import direction: infrastructure never reaches up
  {
    files: ['src/infrastructure/**'],
    rules: {
      'no-restricted-imports': [LEVEL, {
        patterns: [{ group: ['@/features', '@/features/*', '@/app', '@/app/*'], message: 'infrastructure/ must not import features or routes.' }],
      }],
    },
  },
  // Rules 5, 11 and 12: features use public APIs and repositories only, and never import desktop/
  {
    files: ['src/features/**'],
    rules: {
      'no-restricted-imports': [LEVEL, {
        patterns: [
          { group: ['@/features/*/*'], message: 'Import other features through their index.ts (rule 12).' },
          { regex: '^\\.\\./[^.]', message: 'Import other features through @/features/<x> (rule 12).' },
          { group: ['@supabase/*', '@/infrastructure/supabase/client'], message: 'Query Supabase through repositories (rule 11).' },
          { group: ['@/desktop', '@/desktop/*'], message: 'Features never import desktop/ (rule 5).' },
        ],
      }],
    },
  },
  // Rule 5: desktop/ may use a feature's public index.ts only
  {
    files: ['src/desktop/**'],
    rules: {
      'no-restricted-imports': [LEVEL, {
        patterns: [{ group: ['@/features/*/*'], message: 'desktop/ imports a feature only through its index.ts (rule 5).' }],
      }],
    },
  },
]);
