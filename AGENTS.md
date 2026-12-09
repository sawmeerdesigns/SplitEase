This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Folder structure rules

The full plan, folder tree and reasons: [docs/architecture/folder-structure.md](docs/architecture/folder-structure.md). ESLint enforces the import rules (`eslint.config.js`, Part 11 of the plan). Any change to `eslint.config.js` must keep `npm run lint:boundaries` passing; add a probe for every new rule. Import direction (Part 7): `core/` imports only `core/`; `infrastructure/` never imports `features/`, `app/` or UI (`shared/components/`, `desktop/`); `app/` layouts may also import `store/`, `shared/` and `infrastructure/` start-up functions (e.g. `scheduleSync`).

> Rules 1, 4, 6 and 11 amended after the reviews (Rule 1 twice): see [0002](docs/decisions/0002-rule-amendments-after-review.md).

1. Route files only re-export a screen. `_layout.tsx` files may contain navigation-level logic only: auth redirects, the desktop/mobile switch, providers, and app start-up (e.g. starting sync after hydration).
2. Every expense, split, balance and settlement calculation lives once, in `core/`. Platforms never duplicate it.
3. `core/` is pure TypeScript. It never imports React, React Native, Expo, Supabase, Zustand or anything outside `core/`. Inside `core/`, imports are always relative.
4. A component used by one feature lives in that feature. `shared/` holds code used by two or more features, or by `app/` layouts.
5. All desktop-only UI lives in `src/desktop/`. `desktop/` may import a feature's public `index.ts` (hooks/data); features never import `desktop/`.
6. When native and web need different libraries or implementations, they sit behind one adapter in `infrastructure/` (`.native.ts` / `.web.ts` suffixes). Small platform UI tweaks (e.g. `KeyboardAvoidingView` behaviour) may use `Platform.OS` in place.
7. Money is always stored as whole numbers in the smallest unit (paisa/cents), using the `Money` type from `core/money` once it exists. No floats, no `toFixed` maths. Converting to a display string happens only in `shared/formatters`.
8. Every change is written to the persisted outbox before the UI confirms it, and carries a client-generated UUID so retrying it is safe.
9. Supabase RLS is the security boundary. Hiding a button in the app is never a permission check, and every new table ships with RLS policies and a test in `supabase/tests/rls.test.mjs`.
10. Every function in `core/` has tests next to it, and CI enforces a coverage threshold on `src/core/**` (once CI exists: follow-ups 6 and 8).
11. Only `infrastructure/supabase/repositories/` talks to Supabase. Features may call repositories directly or through hooks.
12. Features import other features only through their `index.ts`. Inside a feature, use relative imports.
13. Generated files are never edited by hand: `database.types.ts`, `schema.sql`, `android/`, `ios/`, `dist/`.
14. Database changes are new files in `supabase/migrations/`. Never edit a migration after it has been applied anywhere.
15. Never delete or weaken a test, or turn off a lint rule, to make a change pass.
16. Demo data is only imported through one documented entry point, `src/demo/index.ts`.
