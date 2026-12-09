# 0002: Rule amendments after the restructure review

- **Status:** accepted by the owner (2026-12-10)
- **Date:** 2026-12-10
- **Context:** the independent review of branch `restructure/folder-structure` (after Phase 6) marked several Part 10 rules as failing or at risk. Some failures were real gaps in enforcement. Others came from rules that didn't match how a React Native / Expo app has to be built. This record covers the rule changes. The enforcement fixes are listed at the end.
- **Plan:** [docs/architecture/folder-structure.md](../architecture/folder-structure.md) (Parts 7, 10, 11) · **Record:** [migration-log.md](../architecture/migration-log.md)

## Changes

### Rule 1: route files

- **Was:** "Route files in `app/` only re-export a screen. No logic, no hooks, no data fetching."
- **Problem:** Expo Router `_layout.tsx` files are navigators. `app/_layout.tsx` and `app/(tabs)/_layout.tsx` need hooks (`useStore`, `useEffect`, `useDesktop`) for auth redirects and the desktop/mobile switch. As written, no Expo Router app could meet the rule.
- **Now:** "Route files only re-export a screen. `_layout.tsx` files may contain navigation-level logic only: auth redirects, the desktop/mobile switch, providers, and app start-up (e.g. starting sync after hydration)."
- **Second review:** the root `app/_layout.tsx` starts sync after the store hydrates (`scheduleSync(0)`, already on main). App start-up was added to the rule rather than moving the call.
- **Rejected:** moving layout logic into a `features/shell` screen. That adds a layer whose only job would be to satisfy the rule.

### Rule 4: what belongs in `shared/`

- **Was:** "`shared/` is only for code used by two or more features."
- **Problem:** `AppBar`, `TabBar` and `DesktopShell` belong to the app shell, which `app/` layouts use. They don't belong in any feature, and features can't be imported by layouts except through a feature's index.
- **Now:** "`shared/` holds code used by two or more features, or by `app/` layouts."
- **Rejected:** a separate `shell/` folder for three files.

### Rule 6: platform differences

- **Was:** "When native and web need different implementations, they sit behind one adapter in `infrastructure/`, using `.native.ts` / `.web.ts` suffixes."
- **Problem:** about 15 `Platform.OS` checks are small UI tweaks, such as `KeyboardAvoidingView` behaviour and web-only layout details. Putting each one behind an adapter would cost more than it saves. The rule was meant for different libraries (OCR: ML Kit / Vision vs tesseract.js).
- **Now:** "When native and web need different libraries or implementations, they sit behind one adapter in `infrastructure/` (`.native.ts` / `.web.ts` suffixes). Small platform UI tweaks (e.g. `KeyboardAvoidingView` behaviour) may use `Platform.OS` in place."
- **Still follow-ups** (they pick different implementations, so they belong behind adapters):
  - `ShareExpense`'s `captureRef` result-format check (share-image adapter)
  - `AccountScreen`'s `exportFile`: a file download on web, the share sheet on native
  - `shared/components/ui.tsx` `confirm` / `notify`: `window.confirm` / `alert` (or desktop dialogs) on web, `Alert.alert` on native

### Rule 11: Supabase access

- **Was:** "Only `infrastructure/supabase/repositories/` queries Supabase. Features use repositories through hooks."
- **Problem:** features call repository functions directly. A hook around every one-shot call (`removeMemberRemote`, `setNewPassword`, …) would add nothing.
- **Now:** "Only `infrastructure/supabase/repositories/` talks to Supabase. Features may call repositories directly or through hooks."
- **Enforcement widened:** the rule now applies to all of `src/` except `src/infrastructure/supabase/**`. Before, it only covered `features/`.

### Part 7: app layouts (second review)

- **Added:** "`app/` layouts may also import `store/`, `shared/` and `infrastructure/` start-up functions (e.g. `scheduleSync`)."
- **Why:** layouts need the store for auth redirects, the shell components, and the start-up sync. This matches Rule 1 as amended.

### Part 7: infrastructure and UI

- **Added:** "`infrastructure/` never imports UI (`shared/components/`, `desktop/`)."
- **Why:** repositories calling `notify()` tie data access to the UI and to React Native.
- **Existing exceptions:** `sync.repo.ts` and `expenses.repo.ts`, marked `eslint-disable` and on the follow-up list.

## Enforcement fixes (same change set)

- Boundaries are now checked with `import/no-restricted-paths` on the **resolved** path, so relative imports can't slip past a rule that only matched `@/` strings. The import resolver is set to TypeScript, because Expo's config resolved with Node only and skipped `@/` imports.
- `no-restricted-imports` (package bans) only sees static imports, so dynamic `import('@supabase/…')` is banned with `no-restricted-syntax` outside `repositories/`. `import/no-restricted-paths` does check string-literal dynamic `import()`, so path boundaries cover both forms.
- After the second review:
  - `core/` is an **allowlist**: only `core/`, by relative path (an `@/core` import errors too, keeping Rule 3's "always relative"), plus `node:` built-ins in tests. That covers `@expo/*`, `nativewind`, `tesseract.js`, `package.json`, `.css` and anything outside `src/`.
  - Non-literal dynamic `import()` is banned in `core/`.
  - Rule 12 applies to every importer in `src/`.
  - Only `repositories/` may import `client.ts` or `repositories/db.ts`.
- Every existing violation has an `eslint-disable-next-line <rule> -- <reason>` comment and is on the follow-up list.
- The share-image guard in `paymentQr.test.ts` matches `@/store` as well as relative store imports again.

## What moved as a result

No code moved. This change updates `folder-structure.md` (Parts 6, 7, 10 and 11), `AGENTS.md`, `README.md` and `eslint.config.js`, adds comments on the existing exceptions, and changes one test regex.
