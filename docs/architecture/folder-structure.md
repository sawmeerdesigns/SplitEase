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
3. **Run every check after every commit:** lint, `tsc --noEmit`, unit tests, DB tests and the web build. **The test counts must equal the baseline (139 and 270).** A lower count means a test file was lost or stopped matching the glob.
4. **Never delete or weaken a test** to make a phase pass.
5. **Never delete a file you're unsure about.** Add it to the owner list in `migration-log.md`.
6. **If a check fails and the fix isn't obvious, stop.** Describe what failed and which commit caused it.
7. Each file in Part 6 marked **`*`** is created during a **follow-up** (Part 5), not during the move. Don't create those files in Phases 1–6.

---

# PART 3: The phases

### Phase 1: Tooling

- [ ] Add `"baseUrl": "."` and `"paths": { "@/*": ["src/*"] }` to `tsconfig.json`.
- [ ] Update `tailwind.config.js` content globs to `./src/**/*.{ts,tsx}`.
- [ ] Add the ESLint rules from Part 11, **set to `"warn"`, not `"error"`.**
- [ ] Add the missing npm scripts from Part 11 (`db:types`, `db:dump`) **without** renaming existing scripts.

**Exit:** all checks pass with baseline counts. The app starts on web, and `@/` imports resolve.

### Phase 2: `core/`

- [ ] Move the pure logic from `src/utils/` into `src/core/<area>/`, following the file map. Each test file moves next to its source file.
- [ ] Rename where the tree in Part 6 says to (for example `insights.ts` → `insightsCalculator.ts`).
- [ ] **Do not** split `splitCalculator` into strategy files, and don't create `money.ts` / `allocate.ts`. Those are follow-ups.
- [ ] Any `utils/` file that isn't pure logic (formatting for display, React hooks) goes to `shared/formatters/` or `shared/hooks/` instead.
- [ ] Update all imports to `@/core/...`.

**Exit:** all checks pass with baseline counts. `src/utils/` is empty and deleted.

### Phase 3: `infrastructure/`

- [ ] Move `services/supabase` → `infrastructure/supabase/client.ts`.
- [ ] Move every Supabase query (`supabase.from(...)`, `.storage`, `.auth`, `.functions.invoke`) from screens and services into `infrastructure/supabase/repositories/<area>.repo.ts`. Move whole functions without changing their bodies, and keep their signatures.
- [ ] Move `services/sync` → `infrastructure/sync/`. Keep it as one file (for example `sync.ts`) if that's how it exists today. Splitting it into outbox, worker and scheduler files is a follow-up.
- [ ] Move `services/ocr` + `ocr.web` into an adapter folder (see Part 9):
      `infrastructure/ocr/index.ts`, `index.native.ts`, `index.web.ts`, `ocr.types.ts`.
- [ ] Do the same for the share-image code (`react-native-view-shot` on native, `html2canvas-pro` on web) → `infrastructure/share-image/`. If it's currently one file with a `Platform.OS` check, split the two branches into `.native.ts` / `.web.ts` without changing either branch.
- [ ] Move `services/assistant` → `infrastructure/assistant/`, and `services/paymentQr` → `infrastructure/payment-qr/`.
- [ ] Move `services/prefill` → `features/expenses/prefill.ts` (in Phase 4, or now if nothing blocks it).
- [ ] Move `services/testing/` → `src/test-utils/`.

**Exit:** all checks pass with baseline counts. `src/services/` is empty and deleted. Test receipt scanning and image sharing on **web** in the browser (the platform adapters are where this phase is most likely to break). The owner checks them on a phone.

### Phase 4: `features/`, one feature at a time

Go in this order, smallest and least connected first, and **commit after each one**:

1. `search` → 2. `notifications` → 3. `activity` → 4. `insights` → 5. `auth` → 6. `profile` (keep the route named `account` for now) → 7. `friends` → 8. `groups` → 9. `settle` → 10. `assistant` → 11. `home` → 12. `expenses`

For each feature:

- [ ] Move its screens from `src/screens/` into `src/features/<feature>/`, keeping the folder **flat**.
- [ ] Move components that only this feature uses (from the file map) into the same folder.
- [ ] Desktop-only components that belong to this feature go in `features/<feature>/desktop/`.
- [ ] Create `index.ts`, exporting only what routes or other features need.
- [ ] Update the route file in `src/app/` to re-export from `@/features/<feature>`.
- [ ] Inside the feature use relative imports. From outside, import only `@/features/<feature>`.

**Exit (after each feature):** all checks pass with baseline counts, and the feature's screens open on web.
**Exit (whole phase):** `src/screens/` and `src/components/` are empty and deleted. Shared components now live in `shared/components/`.

### Phase 5: Clean-up

- [ ] Move demo workspace data out of `store/` → `src/demo/`.
- [ ] Move `supabase/rls.test.mjs` and `live.test.mjs` → `supabase/tests/`, and update the test commands.
- [ ] Add `supabase/tests/schema-drift.test.mjs`. It applies every migration to a fresh PGlite database and compares the result (tables, columns, types, constraints, indexes, RLS policies, read from `information_schema` and `pg_catalog`) with a second PGlite database built from `schema.sql`. Any difference fails the test.
  - **If the test fails on the very first run,** the existing `schema.sql` and the migrations have already drifted apart. **Stop and show the owner the differences.** Don't pick a side yourself.
- [ ] Add `src/config/env.ts`, which reads the existing `EXPO_PUBLIC_*` variables. Only move the reads that already exist, with no new behaviour.
- [ ] `.gitignore`: add `dist/`. Add `android/` and `ios/` **only if** step 1.6 found no differences. Then run `git rm -r --cached android ios` so the folders stay on disk.
- [ ] Update paths in `README.md`, `SETUP.md` and `AGENTS.md`.

**Exit:** all checks pass. The DB test count is the baseline **plus** the new drift test(s).

### Phase 6: Turn the rules on

- [ ] Fix every ESLint warning from the Part 11 rules that can be fixed by **moving or re-importing** code.
- [ ] Any warning that would need a **logic change** goes on the follow-up list. Mark its line with `// eslint-disable-next-line no-restricted-imports -- follow-up: <reason>`.
- [ ] Switch the Part 11 rules from `"warn"` to `"error"`.
- [ ] Copy Part 10 (Rules) into `AGENTS.md`, together with a link to this document.

**Exit:** lint passes with the rules as errors, and all tests pass.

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
2. **`Money` type (Rule 7).** Add `core/money/money.ts` (a branded integer type) and `allocate.ts` (splits a total so no paisa/cents are lost). Adopt them in `core/` first, then outward.
3. **Splitting strategies.** Split `splitCalculator.ts` into `equalSplit`, `exactSplit`, `percentageSplit`, `sharesSplit` and `itemSplit`, with `splitCalculator` choosing between them. Existing tests must pass unchanged before any new ones are added.
4. **Outbox and sync files (Rule 8).** If the report from follow-up 1 shows gaps, split `infrastructure/sync/` into `outbox`, `syncWorker`, `syncScheduler` and `syncStatus`. Every change gets a client-generated UUID and is persisted before the UI confirms it. Add a test where the app restarts mid-sync.
5. **Rename `account` to `profile`.** Rename the route, screen and tab label. Keep `app/account.tsx` as a redirect to `/profile` so web bookmarks and shared links keep working.
6. **Coverage threshold (Rule 10).** Measure current coverage of `src/core/**`, set the CI threshold to that number, and raise it over time.
7. **Remove the remaining `eslint-disable` lines** from Phase 6.

---

# PART 6: Target folder structure

Files marked **`*`** are created during follow-ups (Part 5), not during the move.

```
SplitEase/
│
├── src/
│   │
│   ├── app/                              # Expo Router: routes only, every file is a thin re-export
│   │   ├── _layout.tsx                     Root stack + screen titles
│   │   ├── index.tsx                       Redirects to (tabs) or (auth)
│   │   ├── (auth)/
│   │   │   ├── _layout.tsx
│   │   │   ├── login.tsx
│   │   │   └── reset-password.tsx
│   │   ├── (tabs)/
│   │   │   ├── _layout.tsx                 Uses shared/components/TabBar
│   │   │   ├── index.tsx                   → features/home
│   │   │   ├── groups.tsx
│   │   │   ├── friends.tsx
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
│   │   ├── auth/                           LoginScreen, ResetPasswordScreen, useSession
│   │   ├── home/                           HomeScreen, BalanceSummary
│   │   ├── profile/                        ProfileScreen (AccountScreen until follow-up 5), preferences UI
│   │   ├── expenses/
│   │   │   ├── index.ts                    Public API: the only file other code may import
│   │   │   ├── AddExpenseScreen.tsx
│   │   │   ├── ExpenseDetailScreen.tsx
│   │   │   ├── ScanReceiptScreen.tsx
│   │   │   ├── ItemSplitEditor.tsx
│   │   │   ├── ShareExpense.tsx
│   │   │   ├── useExpense.ts
│   │   │   ├── prefill.ts
│   │   │   ├── expenses.types.ts
│   │   │   └── desktop/                    Desktop-only expense UI (e.g. ExpenseTable)
│   │   ├── assistant/                      AssistantScreen (typed expense → parse-expense)
│   │   ├── groups/                         GroupsScreen, GroupDetailScreen, NewGroupScreen
│   │   ├── friends/                        FriendsScreen, FriendDetailScreen, NewFriendScreen
│   │   ├── settle/                         SettleUpScreen, PaymentsScreen, PaymentQrScreen
│   │   ├── activity/
│   │   ├── insights/                       InsightsScreen + its charts
│   │   ├── notifications/
│   │   └── search/
│   │
│   ├── core/                             # Pure TypeScript business logic. No React, no Expo, no Supabase, no I/O
│   │   ├── money/
│   │   │   ├── currency.ts
│   │   │   ├── currency.test.ts
│   │   │   ├── money.ts                  * Branded Money type (integer minor units)
│   │   │   ├── allocate.ts               * Splits a total into parts with no lost paisa/cents
│   │   │   └── money.test.ts             *
│   │   ├── splitting/
│   │   │   ├── splitCalculator.ts          Entry point (after follow-up 3: picks a strategy below)
│   │   │   ├── itemSplit.ts
│   │   │   ├── equalSplit.ts             *
│   │   │   ├── exactSplit.ts             *
│   │   │   ├── percentageSplit.ts        *
│   │   │   ├── sharesSplit.ts            *
│   │   │   └── *.test.ts                   Tests next to each file
│   │   ├── balances/
│   │   │   ├── balances.ts
│   │   │   └── balances.test.ts
│   │   ├── debt-simplification/
│   │   │   ├── debtSimplifier.ts
│   │   │   └── debtSimplifier.test.ts
│   │   ├── settlements/
│   │   │   ├── settlements.ts
│   │   │   └── settlements.test.ts
│   │   ├── parsing/
│   │   │   ├── expenseParser.ts
│   │   │   ├── expenseParser.test.ts
│   │   │   ├── receiptParser.ts
│   │   │   └── receiptParser.test.ts
│   │   ├── sync/
│   │   │   ├── syncMerge.ts                Pure merge + conflict rules (no network)
│   │   │   └── syncMerge.test.ts
│   │   └── insights/
│   │       ├── insightsCalculator.ts
│   │       └── insightsCalculator.test.ts
│   │
│   ├── infrastructure/                   # Everything that talks to the outside world or the device
│   │   ├── supabase/
│   │   │   ├── client.ts
│   │   │   ├── database.types.ts           Generated: npm run db:types. Never edit by hand
│   │   │   └── repositories/               The ONLY place that queries Supabase
│   │   │       ├── expenses.repo.ts
│   │   │       ├── groups.repo.ts
│   │   │       ├── friends.repo.ts
│   │   │       ├── settlements.repo.ts
│   │   │       ├── auth.repo.ts
│   │   │       └── storage.repo.ts         Receipts, payment QR codes, profile pictures
│   │   ├── sync/
│   │   │   ├── sync.ts                     Current sync code, moved as-is
│   │   │   ├── outbox.ts                 * Persisted queue of pending changes
│   │   │   ├── syncWorker.ts             * Sends the outbox, pulls remote changes, calls core/sync
│   │   │   ├── syncScheduler.ts          * Triggers: app start, reconnect, foreground, interval
│   │   │   └── syncStatus.ts             *
│   │   ├── ocr/                            Platform adapter (Part 9)
│   │   │   ├── ocr.types.ts
│   │   │   ├── index.ts                    TypeScript entry; re-exports index.native
│   │   │   ├── index.native.ts             expo-text-extractor (ML Kit / Apple Vision)
│   │   │   └── index.web.ts                tesseract.js
│   │   ├── share-image/                    Platform adapter
│   │   │   ├── index.ts
│   │   │   ├── index.native.ts             react-native-view-shot + expo-sharing
│   │   │   └── index.web.ts                html2canvas-pro
│   │   ├── media/                          expo-image-picker, media-library, file-system
│   │   ├── payment-qr/                     Reading and generating payment QR codes
│   │   ├── assistant/                      Calls the parse-expense edge function
│   │   └── persistence/                    AsyncStorage setup for Zustand persist
│   │
│   ├── shared/                           # Used by 2+ features and specific to none
│   │   ├── components/
│   │   │   ├── ui/                         Button, Card, Avatar, Input, Modal, Badge
│   │   │   ├── AppBar.tsx
│   │   │   ├── TabBar.tsx
│   │   │   ├── Skeleton.tsx
│   │   │   ├── charts/                     Generic react-native-svg chart primitives
│   │   │   └── icons/
│   │   ├── hooks/
│   │   ├── formatters/                     formatMoney, formatDate (display only, no maths)
│   │   └── constants/
│   │
│   ├── desktop/                          # Desktop web shell (≥1024px), shared across features
│   │   ├── DesktopLayout.tsx
│   │   ├── Sidebar.tsx
│   │   ├── CommandPalette.tsx              ⌘K
│   │   ├── DataTable.tsx                   Generic table; feature tables live in features/<x>/desktop/
│   │   ├── StatCards.tsx
│   │   └── Toaster.tsx
│   │
│   ├── store/                            # Global Zustand stores, persisted with AsyncStorage
│   │   ├── sessionStore.ts
│   │   ├── workspaceStore.ts               Groups, friends, expenses (local-first copy)
│   │   └── preferencesStore.ts
│   │
│   ├── demo/                             # Demo workspace data. Never imported by production code paths
│   │   └── demoWorkspace.ts
│   │
│   ├── test-utils/                       # Fake Supabase server, stubs, factories. Tests only
│   │
│   └── config/
│       ├── env.ts                          Reads and validates EXPO_PUBLIC_* variables
│       └── features.ts                   * Feature flags (e.g. AI assistant on/off)
│
├── supabase/
│   ├── migrations/                       # Source of truth for the database
│   ├── schema.sql                        # Generated from migrations. Never edit by hand
│   ├── seed.sql
│   ├── config.toml
│   ├── functions/
│   │   └── parse-expense/
│   │       └── index.ts
│   └── tests/
│       ├── rls.test.mjs                    PGlite: row-level security checks
│       ├── schema-drift.test.mjs           Fails if migrations ≠ schema.sql
│       └── live.test.mjs                   Against a running Supabase (not in default CI)
│
├── docs/
│   ├── architecture/
│   │   ├── overview.md
│   │   ├── folder-structure.md             This file
│   │   ├── migration-log.md                Created in Part 1; the record of the restructure
│   │   └── data-flow.md
│   ├── business-rules/
│   │   ├── money-rules.md
│   │   ├── splitting-rules.md
│   │   ├── balance-rules.md
│   │   └── settlement-rules.md
│   └── decisions/                        # One file per decision: 0001-feature-folder-structure.md, 0002-…
│
├── assets/                               # App icons, splash, fonts
├── public/                               # Web favicon, manifest, PWA icons
├── .github/workflows/                    # CI: lint, typecheck, unit tests, DB tests
│
├── app.json
├── eas.json
├── package.json
├── package-lock.json
├── tsconfig.json                         # "paths": { "@/*": ["src/*"] }
├── eslint.config.js                      # Enforces the import rules (Part 11)
├── tailwind.config.js                    # content: ["./src/**/*.{ts,tsx}"]
├── .env.example
├── .gitignore                            # dist/, .env, and android/ + ios/ once Part 1.6 confirms it's safe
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
              ├────→ shared/, desktop/, store/
```

- `core/` imports nothing outside `core/`.
- `infrastructure/` may import `core/`, but never `features/` or `app/`.
- `features/` may import everything below it, plus other features **only through their `index.ts`**.
- `app/` imports only from `features/` (one re-export per route).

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

1. Route files in `app/` only re-export a screen. No logic, no hooks, no data fetching.
2. Every expense, split, balance and settlement calculation lives once, in `core/`. Platforms never duplicate it.
3. `core/` is pure TypeScript. It never imports React, React Native, Expo, Supabase, Zustand or anything outside `core/`.
4. A component used by one feature lives in that feature. `shared/` is only for code used by two or more features.
5. The desktop layout shell lives in `desktop/`. A desktop-only component that belongs to one feature lives in `features/<feature>/desktop/`.
6. When native and web need different implementations, they sit behind one adapter in `infrastructure/`, using `.native.ts` / `.web.ts` suffixes.
7. Money is always stored as whole numbers in the smallest unit (paisa/cents), using the `Money` type from `core/money` once it exists. No floats, no `toFixed` maths. Converting to a display string happens only in `shared/formatters`.
8. Every change is written to the persisted outbox before the UI confirms it, and carries a client-generated UUID so retrying it is safe.
9. Supabase RLS is the security boundary. Hiding a button in the app is never a permission check, and every new table ships with RLS policies and a test in `supabase/tests/rls.test.mjs`.
10. Every function in `core/` has tests next to it, and CI enforces a coverage threshold on `src/core/**`.
11. Only `infrastructure/supabase/repositories/` queries Supabase. Features use repositories through hooks.
12. Features import other features only through their `index.ts`. Inside a feature, use relative imports.
13. Generated files are never edited by hand: `database.types.ts`, `schema.sql`, `android/`, `ios/`, `dist/`.
14. Database changes are new files in `supabase/migrations/`. Never edit a migration after it has been applied anywhere.
15. Never delete or weaken a test, or turn off a lint rule, to make a change pass.

---

# PART 11: Enforcement

### eslint.config.js (excerpt)

Use `"warn"` during Phases 1–5, then `"error"` from Phase 6 onwards.

```js
// Rule 3: core/ stays pure
{
  files: ['src/core/**'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [
        { group: ['react', 'react-*', 'react-native', 'react-native-*', 'expo', 'expo-*', '@supabase/*', 'zustand', '@react-native-async-storage/*'],
          message: 'core/ must stay pure TypeScript (rule 3).' },
        { group: ['@/features/*', '@/infrastructure/*', '@/shared/*', '@/store/*', '@/desktop/*', '@/app/*'],
          message: 'core/ imports nothing outside core/ (rule 3).' },
      ],
    }],
  },
},
// Import direction: infrastructure never reaches up
{
  files: ['src/infrastructure/**'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [{ group: ['@/features/*', '@/app/*'], message: 'infrastructure/ must not import features or routes.' }],
    }],
  },
},
// Rules 11 and 12: features use public APIs and repositories only
{
  files: ['src/features/**'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [
        { group: ['@/features/*/*'], message: 'Import other features through their index.ts (rule 12).' },
        { group: ['@supabase/*', '@/infrastructure/supabase/client'], message: 'Query Supabase through repositories (rule 11).' },
      ],
    }],
  },
},
```

### package.json scripts

Keep the project's existing `lint`, `test` and `build:web` scripts. Update only their file globs if paths changed. Add:

```json
{
  "typecheck": "tsc --noEmit",
  "test:db": "<existing DB test runner> supabase/tests/rls.test.mjs supabase/tests/schema-drift.test.mjs",
  "db:types": "supabase gen types typescript --local > src/infrastructure/supabase/database.types.ts",
  "db:dump": "supabase db dump --local --schema public -f supabase/schema.sql"
}
```

`db:types` and `db:dump` need the Supabase CLI and Docker (checked in 1.7). Without them, the drift test still protects `schema.sql`.

### CI

On every pull request: lint, typecheck, unit tests, DB tests (RLS + schema drift), web build.

---

# PART 12: Changing these rules later

The rules are meant to hold, but they can change on purpose. A rule doesn't change just because one piece of code is inconvenient.

1. Write a decision record in `docs/decisions/NNNN-<short-name>.md` covering: the rule, the problem it causes, the proposed change, the options you rejected, and what has to move as a result.
2. The owner approves it before any code changes.
3. In **one** pull request, update this document (Part 10), `AGENTS.md`, `eslint.config.js` and any code the change affects. All four must agree.
4. Every check passes with the rule enforced as an error. Never merge a rule change while it's only enforced as a warning or switched off.

A single exception doesn't need a new rule. It gets an `eslint-disable-next-line` comment naming the rule and the reason, plus an entry on the follow-up list so it gets removed later.
