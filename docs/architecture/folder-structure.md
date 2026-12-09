# SplitEase: Restructure Plan, Folder Structure and Rules

SplitEase is one TypeScript codebase for Android, iOS and web (Expo SDK 58, React Native 0.88, React 19, Supabase).

This document has two jobs:

1. **Parts 1–5: the plan for moving the current code into the new structure.** What to check before starting, the phases, where to stop and ask, and what comes after.
2. **Parts 6–12: the target structure and the rules,** which stay in force after the move.

Save it as `docs/architecture/folder-structure.md`. When the move is done, copy Part 10 (Rules) into `AGENTS.md`.

---

## For the agent doing the restructure

Read the whole document before changing anything. Follow the parts in order, and do not skip a phase or start one before the previous phase's exit check has passed.

This is a **move, not a rewrite.** The app must behave exactly the same after every phase. If a step seems to need a logic change, stop and add it to the follow-up list in `migration-log.md` (see Part 1). Don't make the change.

---

# PART 1: Before you start

Do every step here before moving any file. Record the results in a new file, `docs/architecture/migration-log.md`, which you'll keep updating through every phase.

### 1.1 Branch and clean state

- [ ] Working tree is clean (`git status` shows nothing to commit).
- [ ] Create a branch: `git checkout -b restructure/folder-structure`.
- [ ] Never commit `.env`. Check that it's already in `.gitignore`.

### 1.2 Record the baseline

Run each check with the project's **existing** commands (see `package.json`) and write the results into `migration-log.md`:

- [ ] ESLint: number of errors and warnings.
- [ ] TypeScript: `npx tsc --noEmit` passes, or the number of errors.
- [ ] Unit tests: number passing. It should be **139**.
- [ ] Database / RLS tests (PGlite): number passing. It should be **270**.
- [ ] Web build: `npm run build:web` succeeds.

If any of these already fails, **stop and tell the owner.** Never restructure on top of a red baseline, because later failures can't be told apart from existing ones.

### 1.3 Manual smoke test (owner)

The owner runs this once now and again at the end (Part 4). Write the results in `migration-log.md`.

- [ ] Sign in, sign out and reset password
- [ ] Create a group and add a friend
- [ ] Add an expense with each split type (equal, exact, percentage, shares, by item)
- [ ] Scan a receipt (on a phone and on web)
- [ ] Use the AI assistant to add an expense (if it's enabled)
- [ ] Settle up and view or share a payment QR code
- [ ] Share an expense as an image
- [ ] Insights charts render
- [ ] Offline: turn off the network, add an expense, close and reopen the app, then reconnect. The expense survives the restart and reaches Supabase.
- [ ] Desktop web (≥1024px): sidebar, ⌘K search, tables
- [ ] Demo workspace loads

### 1.4 Make a file map

Before moving anything, list **every file in `src/`** in a table in `migration-log.md`:

| Current path | New path | Notes |
|---|---|---|
| `src/utils/splitCalculator.ts` | `src/core/splitting/splitCalculator.ts` | |
| `src/screens/HomeScreen.tsx` | `src/features/home/HomeScreen.tsx` | |
| … | … | |

- For each component in `src/components/`, search for its imports. If **one** feature uses it, it goes in that feature. If **two or more** use it, it goes in `shared/`.
- Mark any file without a clear home with `?`. The owner decides those (see Part 3).

### 1.5 Find everything that refers to paths

Moving files breaks anything that names a path. List each of these with its current value:

- [ ] `tailwind.config.js` → `content: [...]`. NativeWind only styles files that match these globs, so they **must** cover the new folders (`./src/**/*.{ts,tsx}`). If they don't, styles will silently disappear.
- [ ] `tsconfig.json` → `include`, `paths`
- [ ] `babel.config.js` and `metro.config.js`, if present
- [ ] The test glob in `package.json` scripts (where `node:test` looks for `*.test.ts`)
- [ ] `app.json` → plugins and any file paths
- [ ] `eas.json` and `.github/workflows/*`: any script names or paths. **Don't rename an npm script that CI or EAS calls** without updating those files too.
- [ ] `README.md`, `SETUP.md` and `AGENTS.md`: paths they mention

### 1.6 Check the native folders

`android/` and `ios/` will be gitignored and rebuilt from `app.json` by `npx expo prebuild`. That's only safe if nobody edited them by hand.

- [ ] Copy the repo to a temporary folder and run `npx expo prebuild --clean` there.
- [ ] Compare the new `android/` and `ios/` with the committed ones.
- [ ] If they're identical, they're safe to gitignore in Phase 5.
- [ ] If they differ (signing, `Info.plist`, `AndroidManifest.xml`, Gradle settings, native module setup), **stop and list the differences for the owner.** Those edits have to move into `app.json` or a config plugin first.

### 1.7 Check the tools

- [ ] Find out whether the Supabase CLI and Docker are available. They're needed for `db:types` and `db:dump`. If they aren't, note it: the schema drift test (Phase 5) will use PGlite instead.
- [ ] Confirm the `@/` alias works on both web and native after Phase 1. Expo reads `tsconfig` paths, but check it rather than assuming.

**Exit check for Part 1:** `migration-log.md` holds the baseline numbers, the file map, the path references, the native-folder result and the tool check. Commit it as `chore: restructure baseline and file map`.

---

# PART 2: Ground rules for the move

These apply to every phase.

1. **Move and rename only.** Use `git mv` so file history is kept.
   - Allowed: moving files, renaming files, updating import paths, and moving whole functions between files without changing their bodies (Phase 3 only).
   - Not allowed: changing logic, splitting one function into several, merging functions, changing behaviour, adding features or "improving" code along the way.
2. **One commit per phase.** In Phase 4, commit after each feature. Commit messages say what moved, for example `refactor(structure): move money logic into core/`.
3. **Run every check after every commit:** lint, `tsc --noEmit`, unit tests, DB tests and the web build. **The test counts must equal the baseline (139 and 271; see Part 3).** A lower count means a test file was lost or stopped matching the glob.
4. **Never delete or weaken a test** to make a phase pass.
5. **Never delete a file you're unsure about.** Add it to the owner list in `migration-log.md`.
6. **If a check fails and the fix isn't obvious, stop.** Describe what failed and which commit caused it.
7. Each file in Part 6 marked **`*`** is created during a **follow-up** (Part 5), not during the move. Don't create those files in Phases 1–6.

---

# PART 3: The phases

> Amended after Part 1 (see the owner decisions in `migration-log.md`). Expected counts throughout: **139 unit tests and 271 DB checks** (270 RLS checks + the existing schema-drift check in `rls.test.mjs`).

### Phase 1: Tooling

- [ ] Keep the existing `"paths": { "@/*": ["./src/*"] }` in `tsconfig.json` as it is. **Don't add `baseUrl`**: it's deprecated in TypeScript 6 and makes `tsc` fail (TS5101).
- [ ] `tailwind.config.js` content globs already cover `./src/**/*.{ts,tsx}`. Leave them, including the native-only exclusions, as they are.
- [ ] Extend the `node:test` loader (`src/services/testing/hooks.mjs`, later `src/test-utils/hooks.mjs`) so it also resolves `@/` imports, for tests outside `core/`. This is a tooling change, so it's allowed.
- [ ] Add the ESLint rules from Part 11, **set to `"warn"`, not `"error"`.**
- [ ] Add the missing npm scripts from Part 11 (`db:types`, `db:dump`) **without** renaming existing scripts.

**Exit:** all checks pass with baseline counts. The app starts on web.

### Phase 2: `core/`

- [ ] Move the pure logic from `src/utils/` into `src/core/<area>/`, following the file map in `migration-log.md`. Each test file moves next to its source file.
- [ ] Rename where the tree in Part 6 says to (for example `insights.ts` → `insightsCalculator.ts`).
- [ ] Domain types (`src/types/`) move to `src/core/types/`, because `core/` can't import anything outside `core/`.
- [ ] A helper that imports anything outside `core/` (fails Rule 3) moves to the one feature that uses it, or to `shared/` if several do. List it in `migration-log.md`.
- [ ] **Do not** split `splitCalculator` into strategy files, and don't create `money.ts` / `allocate.ts`. Those are follow-ups.
- [ ] Any `utils/` file that isn't pure logic (React hooks) goes to `shared/hooks/` instead.
- [ ] Imports: **inside `src/core/` always relative** (core only imports core, so it stays portable). Everywhere else, import core as `@/core/...`.

**Exit:** all checks pass with baseline counts. `src/utils/` and `src/types/` are empty and deleted. `@/` imports resolve on web and native (export a native bundle to check).

### Phase 3: `infrastructure/`

- [ ] Move `services/supabase` → `infrastructure/supabase/client.ts`.
- [ ] Move every Supabase query (`supabase.from(...)`, `.rpc`, `.storage`, `.auth`) from screens and services into `infrastructure/supabase/repositories/<area>.repo.ts`. Move whole functions without changing their bodies, and keep their signatures. Functions that share module state stay in the same file.
  - A query that sits inline in a screen (not in a function of its own) can't be moved without a logic change. Leave it, mark it with `// eslint-disable-next-line no-restricted-imports -- follow-up: <reason>` in Phase 6, and put it on the follow-up list.
- [ ] Move `services/sync` → `infrastructure/sync/sync.ts`. It keeps what's left once the queries have moved (the scheduler and its triggers). Splitting it into outbox, worker and scheduler files is a follow-up.
- [ ] Move `services/ocr` + `ocr.web` into an adapter folder (see Part 9): `infrastructure/ocr/index.ts`, `index.native.ts`, `index.web.ts`, `ocr.types.ts`.
- [ ] Move `services/paymentQr.ts` (the save / share-image code) → `infrastructure/share-image/index.ts` as **one file**. No `.native` / `.web` split: `html2canvas-pro` already lives inside `react-native-view-shot`'s web path.
- [ ] Move `services/assistant` → `infrastructure/assistant/`.
- [ ] Move `services/prefill` → `features/expenses/prefill.ts` (it doesn't call Supabase).
- [ ] Move `services/testing/` → `src/test-utils/`.

**Exit:** all checks pass with baseline counts. `src/services/` is empty and deleted. Test receipt scanning and image sharing on **web** in the browser. The owner checks them on a phone.

### Phase 4: `features/`, one feature at a time

Go in this order, smallest and least connected first, and **commit after each one**:

1. `search` → 2. `notifications` → 3. `activity` → 4. `insights` → 5. `auth` → 6. `profile` (keep the route named `account` for now) → 7. `friends` → 8. `groups` → 9. `settle` → 10. `assistant` → 11. `home` → 12. `expenses`

Before the first feature, move the components used by two or more features into `shared/components/` (one commit).

For each feature:

- [ ] Move its screens from `src/screens/` into `src/features/<feature>/`, keeping the folder **flat**. For `auth`, `LoginScreen` and `ResetPasswordScreen` move; the route files `app/login.tsx` and `app/reset-password.tsx` stay where they are.
- [ ] Move components that only this feature uses (from the file map) into the same folder.
- [ ] Desktop-only UI **stays in `src/desktop/`** (Rule 5). Don't move desktop files into features.
- [ ] Create `index.ts`, exporting only what routes, `desktop/` or other features need.
- [ ] Update the route file in `src/app/` to re-export from `@/features/<feature>`.
- [ ] Inside the feature use relative imports. From outside, import only `@/features/<feature>`.

**Exit (after each feature):** all checks pass with baseline counts, and the feature's screens open on web.
**Exit (whole phase):** `src/screens/` and `src/components/` are empty and deleted. Shared components now live in `shared/components/`.

### Phase 5: Clean-up

- [ ] Move demo workspace data out of `store/` → `src/demo/`, with **one documented entry point**, `src/demo/index.ts`. Everything else imports demo data only through it. (Isolating demo data from the store and the receipt scanner is a follow-up.)
- [ ] Move `supabase/rls.test.mjs` and `live.test.mjs` → `supabase/tests/`, update the paths inside them and the test commands. The schema-drift check stays where it is, inside `rls.test.mjs`. **Don't add a separate drift test.**
- [ ] Add `src/config/env.ts`, which reads the existing `EXPO_PUBLIC_*` variables. Only move the reads that already exist, with no new behaviour.
- [ ] `.gitignore`: `dist/`, `android/` and `ios/` are already ignored and untracked, and 1.6 found no hand edits. Nothing to do.
- [ ] Update paths in `README.md`, `SETUP.md` and `AGENTS.md`.

**Exit:** all checks pass. The DB count stays **271**.

### Phase 6: Turn the rules on

- [ ] Fix every ESLint warning from the Part 11 rules that can be fixed by **moving or re-importing** code.
- [ ] Any warning that would need a **logic change** goes on the follow-up list. Mark its line with `// eslint-disable-next-line no-restricted-imports -- follow-up: <reason>`.
- [ ] Switch the Part 11 rules from `"warn"` to `"error"`.
- [ ] Copy Part 10 (Rules) into `AGENTS.md`, together with a link to this document.

**Exit:** lint passes with the rules as errors, and all tests pass (139 and 271).

---

# PART 4: Finish the move

- [ ] The owner repeats the **full smoke test from 1.3** on web, Android and iOS, and records the results.
- [ ] Run an EAS **preview** build for Android and iOS. Both succeed.
- [ ] Update `migration-log.md` with the final test counts, any remaining `eslint-disable` lines and the follow-up list.
- [ ] Write `docs/decisions/0001-feature-folder-structure.md`: what changed, why, and what was left for follow-ups.
- [ ] Open a pull request. The description includes the baseline vs final numbers and the follow-up list.

### Stop and ask the owner when:

- the baseline (1.2) is already failing
- the native folders differ from a fresh prebuild (1.6)
- a file has no clear home (`?` in the file map)
- `schema.sql` and the migrations already disagree (Phase 5)
- a step would need a logic change, a deleted test, or a CI / EAS config change
- a check fails and the cause isn't obvious

---

# PART 5: Follow-ups (after the move is merged)

Make each of these its own small pull request, in this order. Each one must keep every test passing, and it **adds** tests for whatever it changes.

1. **Check the code against the rules, and report only.** Compare the current code with Rules 7 (money), 8 (offline durability) and 9 (RLS). List every gap with its file and line, and change nothing. The owner decides what to fix first.
2. **`Money` type (Rule 7).** Add `core/money/money.ts` (a branded integer type) and `allocate.ts` (splits a total so no paisa/cents are lost; today `allocate()` lives in `splitCalculator.ts`). Adopt them in `core/` first, then outward.
3. **Splitting strategies.** Split `splitCalculator.ts` into `equalSplit`, `exactSplit`, `percentageSplit`, `sharesSplit` and `itemSplit`, with `splitCalculator` choosing between them. Existing tests must pass unchanged before any new ones are added.
4. **Outbox and sync files (Rule 8).** If the report from follow-up 1 shows gaps, split `infrastructure/sync/` into `outbox`, `syncWorker`, `syncScheduler` and `syncStatus`. Every change gets a client-generated UUID and is persisted before the UI confirms it. Add a test where the app restarts mid-sync.
5. **Rename `account` to `profile`.** Rename the route, screen and tab label. Keep `app/account.tsx` as a redirect to `/profile` so web bookmarks and shared links keep working.
6. **Coverage threshold (Rule 10).** Measure current coverage of `src/core/**`, set the CI threshold to that number (needs follow-up 8), and raise it over time.
7. **Remove the remaining `eslint-disable` lines** from Phase 6.
8. **CI.** Set up a GitHub Actions workflow (lint, typecheck, unit, DB, web build).
9. **Isolate demo data** from the store and the receipt scanner.
10. **`(auth)` route group.** Move `app/login.tsx` and `app/reset-password.tsx` into `app/(auth)/` with its own `_layout.tsx`, and add the `app/index.tsx` redirect if still wanted (new behaviour, so not part of the move).
11. **Files marked `*` in Part 6 that need code pulled out of existing files** (`BalanceSummary`, `useExpense`, `expenses.types`, `useSession`, the split stores, the `ui/` split, `formatters/`, `constants/`, the `media/` and `persistence/` adapters, `DesktopLayout`, the architecture and business-rule docs). Never create them by extracting code during the move.

---

# PART 6: Target folder structure

Files marked **`*`** don't exist yet. They are created during follow-ups (Part 5), never by pulling code out of existing files during the move. (Amended after Part 1 to match this repo.)

```
SplitEase/
│
├── src/
│   │
│   ├── app/                              # Expo Router: routes only, every file is a thin re-export
│   │   ├── _layout.tsx                     Root stack + screen titles
│   │   ├── index.tsx                     * Redirects to (tabs) or (auth): follow-up 10
│   │   ├── (auth)/                       * Route group with its own _layout: follow-up 10
│   │   ├── login.tsx                       → features/auth
│   │   ├── reset-password.tsx              → features/auth
│   │   ├── (tabs)/
│   │   │   ├── _layout.tsx                 Uses shared/components/TabBar
│   │   │   ├── index.tsx                   → features/home
│   │   │   ├── groups.tsx
│   │   │   ├── friends.tsx
│   │   │   ├── account.tsx                 → features/profile
│   │   │   └── profile.tsx               * Renamed from account.tsx in follow-up 5 (account.tsx stays as a redirect)
│   │   ├── expense/
│   │   │   ├── [id].tsx
│   │   │   ├── add.tsx
│   │   │   ├── scan.tsx
│   │   │   └── assistant.tsx
│   │   ├── group/
│   │   │   ├── [id].tsx
│   │   │   └── new.tsx
│   │   ├── friend/
│   │   │   ├── [id].tsx
│   │   │   └── new.tsx
│   │   ├── settle.tsx
│   │   ├── payments.tsx
│   │   ├── payment-qr.tsx
│   │   ├── activity.tsx
│   │   ├── insights.tsx
│   │   ├── notifications.tsx
│   │   └── search.tsx
│   │
│   ├── features/                         # One folder per product area. Start flat; add subfolders only past ~5 files of one kind
│   │   ├── auth/                           LoginScreen, ResetPasswordScreen, useSession *
│   │   ├── home/                           HomeScreen, BalanceSummary *
│   │   ├── profile/                        AccountScreen (ProfileScreen after follow-up 5), ProfileEditor, PaymentQrEditor
│   │   ├── expenses/
│   │   │   ├── index.ts                    Public API: the only file other code may import
│   │   │   ├── AddExpenseScreen.tsx
│   │   │   ├── ExpenseDetailScreen.tsx
│   │   │   ├── ScanReceiptScreen.tsx
│   │   │   ├── ItemSplitEditor.tsx
│   │   │   ├── ShareExpense.tsx
│   │   │   ├── prefill.ts
│   │   │   ├── useExpense.ts             *
│   │   │   └── expenses.types.ts         *
│   │   ├── assistant/                      AssistantScreen, assistantDraft (+ test: imports a feature type, so not core)
│   │   ├── groups/                         GroupsScreen, GroupDetailScreen, NewGroupScreen
│   │   ├── friends/                        FriendsScreen, FriendDetailScreen, AddFriendScreen
│   │   ├── settle/                         SettleUpScreen, PaymentsScreen, PaymentQrScreen
│   │   ├── activity/
│   │   ├── insights/                       InsightsScreen
│   │   ├── notifications/
│   │   └── search/
│   │
│   ├── core/                             # Pure TypeScript business logic. No React, no Expo, no Supabase, no I/O. Relative imports only
│   │   ├── types/
│   │   │   └── index.ts                    Domain types (moved from src/types/)
│   │   ├── money/
│   │   │   ├── currency.ts
│   │   │   ├── currency.test.ts
│   │   │   ├── money.ts                  * Branded Money type (integer minor units)
│   │   │   ├── allocate.ts               * Splits a total into parts with no lost paisa/cents
│   │   │   └── money.test.ts             *
│   │   ├── splitting/
│   │   │   ├── splitCalculator.ts          Entry point (after follow-up 3: picks a strategy below)
│   │   │   ├── itemSplit.ts
│   │   │   ├── expenseForm.ts
│   │   │   ├── equalSplit.ts             *
│   │   │   ├── exactSplit.ts             *
│   │   │   ├── percentageSplit.ts        *
│   │   │   ├── sharesSplit.ts            *
│   │   │   └── *.test.ts                   Tests next to each file
│   │   ├── balances/                       balances.ts (+ test)
│   │   ├── debt-simplification/            debtSimplifier.ts (+ test)
│   │   ├── settlements/                    settlements.ts (+ test)
│   │   ├── parsing/                        expenseParser.ts, receiptParser.ts (+ tests)
│   │   ├── sync/                           syncMerge.ts (+ test): pure merge + conflict rules (no network)
│   │   ├── insights/                       insightsCalculator.ts (+ test)
│   │   ├── categories/                     categories.ts
│   │   ├── ids/                            id.ts (client-generated UUIDs)
│   │   ├── people/                         people.ts, guestLink.ts (+ tests)
│   │   ├── notifications/                  notifications.ts (+ test)
│   │   ├── payment-qr/                     paymentQr.ts (+ test): QR view model, data-URI parsing
│   │   ├── auth/                           recovery.ts (+ test): recovery-link parsing
│   │   ├── recurrence/                     recurrence.ts (+ test)
│   │   └── sharing/                        expenseSummary.ts (+ test)
│   │
│   ├── infrastructure/                   # Everything that talks to the outside world or the device
│   │   ├── supabase/
│   │   │   ├── client.ts
│   │   │   ├── database.types.ts         * Generated: npm run db:types (needs Docker). Never edit by hand
│   │   │   └── repositories/               The ONLY place that queries Supabase
│   │   │       ├── db.ts                   Shared db() / check() helpers
│   │   │       ├── auth.repo.ts
│   │   │       ├── sync.repo.ts            Push / pull of the local-first copy (+ profile settings, which share its state)
│   │   │       ├── expenses.repo.ts
│   │   │       ├── groups.repo.ts
│   │   │       ├── friends.repo.ts
│   │   │       ├── settlements.repo.ts
│   │   │       └── storage.repo.ts         Receipts, payment QR codes, profile pictures
│   │   ├── sync/
│   │   │   ├── sync.ts                     Current scheduler + triggers, moved as-is
│   │   │   ├── sync.test.ts
│   │   │   ├── outbox.ts                 * Persisted queue of pending changes
│   │   │   ├── syncWorker.ts             *
│   │   │   ├── syncScheduler.ts          *
│   │   │   └── syncStatus.ts             *
│   │   ├── ocr/                            Platform adapter (Part 9)
│   │   │   ├── index.ts                    Native (expo-text-extractor: ML Kit / Apple Vision) + TypeScript entry
│   │   │   ├── index.web.ts                tesseract.js
│   │   │   ├── index.native.ts           * Only if index.ts becomes a pure re-export (code would have to be pulled out)
│   │   │   └── ocr.types.ts              * Same: OcrResult lives in index.ts today
│   │   ├── share-image/
│   │   │   └── index.ts                    Save / share an image (one file; view-shot's web path uses html2canvas-pro)
│   │   ├── assistant/
│   │   │   └── assistant.ts                Offline parser + optional parse-expense edge function
│   │   ├── media/                        * expo-image-picker, media-library, file-system
│   │   └── persistence/                  * AsyncStorage setup for Zustand persist
│   │
│   ├── shared/                           # Used by 2+ features, or by app/ layouts (rule 4)
│   │   ├── components/
│   │   │   ├── ui.tsx                      Button, Card, Avatar, … (one file today; ui/ folder *)
│   │   │   ├── Text.tsx
│   │   │   ├── icons.tsx
│   │   │   ├── AppBar.tsx
│   │   │   ├── TabBar.tsx
│   │   │   ├── Skeleton.tsx
│   │   │   ├── SettlementCard.tsx
│   │   │   ├── AddPersonByName.tsx
│   │   │   ├── DesktopShell.tsx            Native no-op + .web lazy loader of the desktop shell
│   │   │   ├── DesktopViews.tsx            Native no-op + .web bridge to the desktop views
│   │   │   └── charts/                     Charts.tsx (react-native-svg)
│   │   ├── hooks/                          useDesktop (.ts + .web.ts)
│   │   ├── formatters/                   * formatMoney, formatDate (display only, no maths)
│   │   └── constants/                    *
│   │
│   ├── desktop/                          # ALL desktop-only web UI (≥1024px), one lazy web-only chunk (Rule 5)
│   │   ├── Shell.tsx                       Chunk entry; re-exports the views below (DesktopLayout.tsx *)
│   │   ├── Sidebar.tsx
│   │   ├── CommandPalette.tsx              ⌘K
│   │   ├── ConfirmDialog.tsx
│   │   ├── Toaster.tsx, toasts.ts
│   │   ├── NotificationPopover.tsx
│   │   ├── DataTable.tsx                   Generic table
│   │   ├── StatCards.tsx
│   │   ├── ActivityTable.tsx               Feature views stay here too (Rule 5)
│   │   ├── LedgerTable.tsx
│   │   ├── AccountSettings.tsx
│   │   ├── Dropzone.tsx
│   │   ├── layout.ts
│   │   ├── *.test.ts                       Incl. tokens.test.ts, which guards this folder
│   │   └── LICENSE-BoardUI
│   │
│   ├── store/                            # Global Zustand store, persisted with AsyncStorage
│   │   ├── index.ts
│   │   ├── sessionStore.ts               *
│   │   ├── workspaceStore.ts             *
│   │   └── preferencesStore.ts           *
│   │
│   ├── demo/                             # Demo workspace data. Only imported through index.ts
│   │   ├── index.ts                        The one documented entry point
│   │   ├── demoData.ts (+ test), demoQr.ts, demoReceipt.ts
│   │   └── demoWorkspace.ts              * (if the files are ever merged)
│   │
│   ├── test-utils/                       # Fake Supabase server, stubs, node:test loader. Tests only
│   │
│   └── config/
│       ├── env.ts                          Reads the EXPO_PUBLIC_* variables
│       └── features.ts                   * Feature flags (e.g. AI assistant on/off)
│
├── supabase/
│   ├── migrations/                       # Source of truth for the database
│   ├── schema.sql                        # Equivalent to the migrations (checked by rls.test.mjs). Never edit by hand
│   ├── config.jsonc
│   ├── functions/
│   │   └── parse-expense/
│   │       └── index.ts
│   └── tests/
│       ├── rls.test.mjs                    PGlite: RLS checks + the schema-drift check (migrations ≠ schema.sql fails)
│       └── live.test.mjs                   Against a running Supabase
│
├── docs/
│   ├── architecture/
│   │   ├── folder-structure.md             This file
│   │   ├── migration-log.md                Created in Part 1; the record of the restructure
│   │   ├── overview.md                   *
│   │   └── data-flow.md                  *
│   ├── business-rules/                   * money-rules.md, splitting-rules.md, balance-rules.md, settlement-rules.md
│   └── decisions/                        # One file per decision: 0001-feature-folder-structure.md, 0002-…
│
├── assets/                               # App icons, splash
├── public/                               # Web favicon, manifest, PWA icons
├── .github/workflows/                    * CI: follow-up 8
│
├── app.json
├── eas.json
├── package.json
├── package-lock.json
├── tsconfig.json                         # "paths": { "@/*": ["./src/*"] } (no baseUrl)
├── eslint.config.js                      # Enforces the import rules (Part 11)
├── tailwind.config.js                    # content: ["./src/**/*.{ts,tsx}"] (+ native-only exclusions)
├── .env.example
├── .gitignore                            # dist/, .env, /android, /ios
├── AGENTS.md
├── README.md
└── SETUP.md
```

---

# PART 7: Import direction

```
app/  →  features/  →  core/
              │          ↑
              ├────→ infrastructure/   (may import core/)
              ├────→ shared/, store/
desktop/  ──→ features/ (index.ts only)
```

- `core/` imports nothing outside `core/`.
- `infrastructure/` may import `core/`, but never `features/` or `app/`.
- `infrastructure/` never imports UI (`shared/components/`, `desktop/`) (amended after the review, [0002](../decisions/0002-rule-amendments-after-review.md)).
- `features/` may import everything below it, plus other features **only through their `index.ts`**.
- `app/` imports only from `features/` (one re-export per route).
- `app/` layouts may also import `store/`, `shared/` and `infrastructure/` start-up functions (e.g. `scheduleSync`) (amended after the second review, [0002](../decisions/0002-rule-amendments-after-review.md)).
- `desktop/` may import a feature's `index.ts`; features never import `desktop/` (Rule 5, amended after Part 1).

---

# PART 8: How a change flows (local-first)

1. A screen calls a feature hook, for example `useExpense().add(...)`.
2. The hook works out the amounts with `core/` and writes the result to `workspaceStore` (persisted), so the UI updates at once.
3. In the same step it adds the change to the sync outbox, with a client-generated UUID.
4. The sync worker sends the outbox through `infrastructure/supabase/repositories/`, pulls remote changes and merges them with `core/sync/syncMerge`.
5. Supabase RLS decides what is allowed. If the server rejects a change, the worker rolls it back locally and reports it.

This is the target behaviour. Follow-up 1 checks how closely the current code matches it.

---

# PART 9: Platform adapters

When native and web need different libraries, put them in one folder in `infrastructure/`:

```
infrastructure/ocr/
  ocr.types.ts        The interface both platforms implement
  index.ts            export * from './index.native'  (gives TypeScript one entry point)
  index.native.ts     Native implementation
  index.web.ts        Web implementation
```

Metro picks `index.native.ts` or `index.web.ts` automatically from the suffix. Callers always import `@/infrastructure/ocr` and never check `Platform.OS`.
A plain `native.ts` / `web.ts` will **not** be picked automatically. The platform must be in the suffix.

---

# PART 10: Rules (copy into AGENTS.md)

> Rules 1, 4, 6 and 11 amended after the reviews (Rule 1 twice): see [0002](../decisions/0002-rule-amendments-after-review.md).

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

---

# PART 11: Enforcement

### eslint.config.js

All rules are `"error"`. Amended after the reviews ([0002](../decisions/0002-rule-amendments-after-review.md)):

- **Boundaries** are checked on the **resolved** path with `import/no-restricted-paths`, so relative and `@/` imports are both caught. This includes dynamic `import()` with a string-literal specifier (the reviewer's probes showed this).
- **Package bans** use `no-restricted-imports`. It only sees static imports, so dynamic `import('@supabase/…')` is banned with `no-restricted-syntax`.
- **`core/` is an allowlist:** only `core/`, by relative path (an `@/core` import errors too, keeping Rule 3's "always relative"), plus `node:` built-ins in tests. Non-literal dynamic `import()` is banned there, because its target can't be checked.
- **Resolver:** set to TypeScript (tsconfig paths), because Expo's config resolves with Node only, which skips `@/` imports.

**Boundary probes:** `scripts/boundary-probes.tsv` lists imports that must error and imports that must stay allowed. `scripts/check-boundaries.mjs` lints each one and counts only the import-rule messages. `npm run lint` runs it (`lint:boundaries`). Any change to `eslint.config.js` must keep `npm run lint:boundaries` passing; add a probe for every new rule.

This is the whole file:

```js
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
// Rule 3 allowlist: core/ imports only core/, always relative; tests may also use node: built-ins.
const CORE_ONLY = /* regex source */ '^(?!\\.{1,2}/)';
const CORE_OR_NODE = '^(?!\\.{1,2}/|node:)';
const coreRules = (allowed) => ({
  'no-restricted-imports': ['error', { patterns: [{ regex: allowed, message: 'core/ imports only core/, with relative paths (rule 3); tests may also use node: built-ins.' }] }],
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
```

### package.json scripts

Keep the project's existing `lint`, `test` and `build:web` scripts. Update only their file globs if paths changed. Add or update:

```json
{
  "typecheck": "tsc --noEmit",
  "test:db": "node supabase/tests/rls.test.mjs",
  "db:types": "supabase gen types typescript --local > src/infrastructure/supabase/database.types.ts",
  "db:dump": "supabase db dump --local --schema public -f supabase/schema.sql"
}
```

`db:types` and `db:dump` need the Supabase CLI and Docker (checked in 1.7). Without them, the drift check in `rls.test.mjs` still protects `schema.sql`.

### CI

There is no CI yet. Setting up a GitHub Actions workflow (lint, typecheck, unit, DB, web build) is follow-up 8. Until then, run every check locally.

---

# PART 12: Changing these rules later

The rules are meant to hold, but they can change on purpose. A rule doesn't change just because one piece of code is inconvenient.

1. Write a decision record in `docs/decisions/NNNN-<short-name>.md` covering: the rule, the problem it causes, the proposed change, the options you rejected, and what has to move as a result.
2. The owner approves it before any code changes.
3. In **one** pull request, update this document (Part 10), `AGENTS.md`, `eslint.config.js` and any code the change affects. All four must agree.
4. Every check passes with the rule enforced as an error. Never merge a rule change while it's only enforced as a warning or switched off.

A single exception doesn't need a new rule. It gets an `eslint-disable-next-line` comment naming the rule and the reason, plus an entry on the follow-up list so it gets removed later.
