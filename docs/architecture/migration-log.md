# Migration log: folder-structure restructure

The record of the restructure described in [folder-structure.md](folder-structure.md). Updated after every phase.

| | |
|---|---|
| Branch | `restructure/folder-structure` |
| Branched from | `sameer` @ `3f6092f` (identical to `main` @ `3f6092f`) |
| Part 1 recorded | 2026-12-10 |
| Status | Phases 1–6 done (branch `restructure/folder-structure`), review findings fixed, rules amended (ADR 0002). Part 4 (owner smoke test on phones, EAS preview builds, pull request) not started. |

---

## 1.1 Branch and clean state

- [x] Working tree was clean before branching (`git status` showed nothing to commit).
- [x] Branch created: `restructure/folder-structure`. First commit `388778e docs: add restructure plan`: the plan, byte-identical to the attached file (SHA-256 `066409ca…a5bc3` for both).
- [x] `.env` is ignored (`.gitignore:34: .env`, plus `.env.*` with `!.env.example`). `git log --all -- .env` is empty: it has never been committed.

---

## 1.2 Baseline

Run on `388778e` with the project's own scripts. Node v26.5.0, npm 12.1.0, Expo CLI 58.1.23, TypeScript 6.0.3.

| Check | Command | Result |
|---|---|---|
| ESLint | `npm run lint` (`expo lint`) | **0 errors, 0 warnings** (exit 0) |
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **passes, 0 errors** |
| Unit tests | `npm test` (`node --test 'src/**/*.test.ts'`) | **139 / 139 pass**, 0 fail, 0 skipped (24 test files) |
| DB / RLS tests | `npm run test:db` (`node supabase/rls.test.mjs`) | **271 / 271 PASS lines, 0 FAIL**: **270 RLS/storage checks + 1 existing schema-drift check** (`PASS schema.sql matches 10 migrations (761 catalog entries)`) |
| Web build | `npm run build:web` (`expo export -p web`) | **succeeds**: 2779 modules, 30 web bundles, exported to `dist/` |

**Nothing is failing.** The only difference from the plan's expected numbers: the DB suite prints 271 PASS lines, because `rls.test.mjs` already contains a schema-drift check (see "Plan vs this codebase", item 1). The 270 RLS figure matches.

**How to count in later phases:** unit = the `ℹ pass` line of `npm test`. DB = `grep -c '^PASS'` on the `npm run test:db` output. **Baseline: 271** (270 RLS + 1 drift), per owner decision 1.

---

## 1.3 Manual smoke test (owner)

Not done yet. **The owner runs this.** Fill in each row with web / Android / iOS results.

| Check | Web | Android | iOS | Notes |
|---|---|---|---|---|
| Sign in, sign out, reset password | | | | |
| Create a group and add a friend | | | | |
| Expense with each split type (equal, exact, percentage, shares, by item) | | | | |
| Scan a receipt (phone and web) | | | | |
| AI assistant adds an expense (if enabled) | | | | |
| Settle up; view / share a payment QR | | | | |
| Share an expense as an image | | | | |
| Insights charts render | | | | |
| Offline: add an expense, close and reopen, reconnect; it survives and syncs | | | | |
| Desktop web (≥1024px): sidebar, ⌘K, tables | | | | |
| Demo workspace loads | | | | |

---

## 1.4 File map

All **138** tracked files under `src/` (`git ls-files src`). Placement is based on each file's **direct importers**, which were found with a script over every relative import in `src/`. Platform pairs (`X.tsx` + `X.web.tsx`) count as one module.

Legend: **same** = path unchanged. **?** = no clear home, or the move as written in the plan would break something. The owner decides these (see "Owner decisions needed").

### `src/app/` (routes, 23 files)

| Current path | New path | Notes |
|---|---|---|
| `src/app/_layout.tsx` | same | Imports change (`AppBar`, `DesktopShell`, `sync`). Must keep `import '../../global.css'`. |
| `src/app/(tabs)/_layout.tsx` | same | Imports `TabBar`, `AppBar`, `useDesktop`, store. |
| `src/app/(tabs)/index.tsx` | same | → `@/features/home` |
| `src/app/(tabs)/groups.tsx` | same | → `@/features/groups` |
| `src/app/(tabs)/friends.tsx` | same | → `@/features/friends` |
| `src/app/(tabs)/account.tsx` | same | → `@/features/profile`. Renamed to `profile.tsx` only in follow-up 5. |
| `src/app/activity.tsx` | same | → `@/features/activity` |
| `src/app/insights.tsx` | same | → `@/features/insights` |
| `src/app/notifications.tsx` | same | → `@/features/notifications` |
| `src/app/search.tsx` | same | → `@/features/search` |
| `src/app/settle.tsx` | same | → `@/features/settle` |
| `src/app/payments.tsx` | same | → `@/features/settle` |
| `src/app/payment-qr.tsx` | same | → `@/features/settle` |
| `src/app/expense/[id].tsx` | same | → `@/features/expenses` |
| `src/app/expense/add.tsx` | same | → `@/features/expenses` |
| `src/app/expense/scan.tsx` | same | → `@/features/expenses` |
| `src/app/expense/assistant.tsx` | same | → `@/features/assistant` |
| `src/app/group/[id].tsx` | same | → `@/features/groups` |
| `src/app/group/new.tsx` | same | → `@/features/groups` |
| `src/app/friend/[id].tsx` | same | → `@/features/friends` |
| `src/app/friend/new.tsx` | same | → `@/features/friends` |
| `src/app/login.tsx` | `src/app/(auth)/login.tsx` **?** | Part 6 puts it in an `(auth)` group. That needs a new `(auth)/_layout.tsx` and changes to the root `Stack.Screen name="login"` entry: navigator configuration, not a move. Could stay at `src/app/login.tsx`. |
| `src/app/reset-password.tsx` | `src/app/(auth)/reset-password.tsx` **?** | Same as above. It is deliberately outside the `Stack.Protected` guard (it opens signed in or not); a group must keep that. |
| *(new)* | `src/app/index.tsx` **?** | Part 6 lists "Redirects to (tabs) or (auth)". `(tabs)/index.tsx` already serves `/`, so a second `/` route would clash, and a redirect is new logic. |

### `src/screens/` → `src/features/` (21 files)

| Current path | New path | Notes |
|---|---|---|
| `src/screens/SearchScreen.tsx` | `src/features/search/SearchScreen.tsx` | Exports `useSearch`, used by `desktop/CommandPalette` (see desktop rows). |
| `src/screens/NotificationsScreen.tsx` | `src/features/notifications/NotificationsScreen.tsx` | Exports `ICON`, used by `desktop/NotificationPopover`. |
| `src/screens/ActivityScreen.tsx` | `src/features/activity/ActivityScreen.tsx` | Exports `ActivityRow` (used by Home) and `ICON`, `DATES`, `renderActivity` (used by `desktop/ActivityTable`). These must be in `activity/index.ts`. |
| `src/screens/InsightsScreen.tsx` | `src/features/insights/InsightsScreen.tsx` | |
| `src/screens/LoginScreen.tsx` | `src/features/auth/LoginScreen.tsx` | Imports the Supabase client directly (null check only, no queries). |
| `src/screens/ResetPasswordScreen.tsx` | `src/features/auth/ResetPasswordScreen.tsx` | Calls `supabase.auth.signOut()` directly (line 40): goes to `auth.repo.ts` in Phase 3. |
| `src/screens/AccountScreen.tsx` | `src/features/profile/AccountScreen.tsx` | Renamed `ProfileScreen` only in follow-up 5. Exports `PREFS`, used by `desktop/AccountSettings`. |
| `src/screens/FriendsScreen.tsx` | `src/features/friends/FriendsScreen.tsx` | Exports `sendReminder`, used by `FriendDetailScreen` (same feature, relative import). |
| `src/screens/FriendDetailScreen.tsx` | `src/features/friends/FriendDetailScreen.tsx` | |
| `src/screens/AddFriendScreen.tsx` | `src/features/friends/AddFriendScreen.tsx` **?** | Part 6 names it `NewFriendScreen`. Rename or keep? |
| `src/screens/GroupsScreen.tsx` | `src/features/groups/GroupsScreen.tsx` | |
| `src/screens/GroupDetailScreen.tsx` | `src/features/groups/GroupDetailScreen.tsx` | |
| `src/screens/NewGroupScreen.tsx` | `src/features/groups/NewGroupScreen.tsx` | |
| `src/screens/SettleUpScreen.tsx` | `src/features/settle/SettleUpScreen.tsx` | |
| `src/screens/PaymentsScreen.tsx` | `src/features/settle/PaymentsScreen.tsx` | |
| `src/screens/PaymentQrScreen.tsx` | `src/features/settle/PaymentQrScreen.tsx` | |
| `src/screens/AssistantScreen.tsx` | `src/features/assistant/AssistantScreen.tsx` | Imports `prefill` (→ expenses) through `@/features/expenses`. |
| `src/screens/HomeScreen.tsx` | `src/features/home/HomeScreen.tsx` | Imports `ActivityRow` through `@/features/activity`. Part 6 mentions a `BalanceSummary`: none exists. The balance card is inline, and extracting it would be a rewrite. |
| `src/screens/AddExpenseScreen.tsx` | `src/features/expenses/AddExpenseScreen.tsx` | |
| `src/screens/ExpenseDetailScreen.tsx` | `src/features/expenses/ExpenseDetailScreen.tsx` | |
| `src/screens/ScanReceiptScreen.tsx` | `src/features/expenses/ScanReceiptScreen.tsx` | Imports `store/demoReceipt` (demo data on a production path). |

### `src/components/` (17 files)

| Current path | New path | Direct importers → decision |
|---|---|---|
| `src/components/AddPersonByName.tsx` | `src/shared/components/AddPersonByName.tsx` | expenses, friends, groups → shared |
| `src/components/AppBar.tsx` | `src/shared/components/AppBar.tsx` | app layouts + search. Part 6 names it shared. |
| `src/components/Charts.tsx` | `src/shared/components/charts/Charts.tsx` | groups, insights → shared |
| `src/components/icons.tsx` | `src/shared/components/icons.tsx` | everything → shared. Part 6 shows an `icons/` folder; it's one file today. |
| `src/components/Text.tsx` | `src/shared/components/Text.tsx` | everything → shared |
| `src/components/ui.tsx` | `src/shared/components/ui.tsx` | everything → shared. Part 6 shows a `ui/` folder (Button, Card, Avatar…). Today it's one file with ~20 exports, and splitting it is not a move. Also exports `notify`/`confirm`/`goBack` (non-visual). |
| `src/components/Skeleton.tsx` | `src/shared/components/Skeleton.tsx` | activity, friends, groups, home, insights, notifications → shared |
| `src/components/SettlementCard.tsx` | `src/shared/components/SettlementCard.tsx` | friends, groups, insights, settle + `desktop/LedgerTable` → shared |
| `src/components/TabBar.tsx` | `src/shared/components/TabBar.tsx` | Only `app/(tabs)/_layout`. Part 6 says shared, although Rule 4 says 2+ features. |
| `src/components/ItemSplitEditor.tsx` | `src/features/expenses/ItemSplitEditor.tsx` | AddExpense, ScanReceipt → expenses |
| `src/components/ShareExpense.tsx` | `src/features/expenses/ShareExpense.tsx` | ExpenseDetail → expenses. Contains the `captureRef` call with a `Platform.OS` option (see share-image). |
| `src/components/PaymentQrEditor.tsx` | `src/features/profile/PaymentQrEditor.tsx` | AccountScreen + `desktop/AccountSettings` (profile's desktop view) → profile |
| `src/components/ProfileEditor.tsx` | `src/features/profile/ProfileEditor.tsx` | AccountScreen + `desktop/AccountSettings` → profile |
| `src/components/DesktopShell.tsx` | **?** | Native no-op twin of the desktop shell, used only by `app/_layout.tsx`. Rule 5 says the shell goes in `desktop/`, but `desktop/tokens.test.ts` requires every file in `src/desktop/` to start with the BoardUI attribution (these two don't), and fails any non-`.web` file that imports a `desktop` path. Proposal: `src/shared/components/DesktopShell.tsx`. |
| `src/components/DesktopShell.web.tsx` | **?** | Lazy-loads `desktop/Shell` as a separate chunk. Same constraint as above. |
| `src/components/DesktopViews.tsx` | **?** | Native no-op twins of the lazy desktop views (ActivityTable, LedgerTable, StatCards, AccountSettings, Dropzone, DateInput). Used by 7 features. Proposal: `src/shared/components/DesktopViews.tsx`. |
| `src/components/DesktopViews.web.tsx` | **?** | The lazy bridge into the `desktop/Shell` chunk. Same constraint. |

### `src/desktop/` (18 files)

Every desktop component is reached only through `desktop/Shell.tsx`. It is loaded as one lazy web-only chunk, and `components/DesktopViews.web.tsx` pulls the feature views out of it. Moving feature views into `features/<x>/desktop/` (Rule 5) means the shell chunk would import features (upward, against Part 7). It also takes them out of `tokens.test.ts`'s scan, which weakens a test, and `tokens.test.ts` fails any non-`.web` file in a feature (such as its `index.ts`) that imports `./desktop/...`. Those rows are marked **?**.

| Current path | New path | Notes |
|---|---|---|
| `src/desktop/Shell.tsx` | same **?** | Part 6 calls it `DesktopLayout.tsx`. Rename or keep? It also re-exports the feature views (see above). |
| `src/desktop/Sidebar.tsx` | same | Shell |
| `src/desktop/CommandPalette.tsx` | same **?** | Shell. Imports `useSearch` from the search screen (desktop → feature). |
| `src/desktop/DataTable.tsx` | same | Generic table |
| `src/desktop/StatCards.tsx` | same **?** | Part 6 keeps it in `desktop/`, but only Home uses it, so Rule 5 would put it in `features/home/desktop/`. |
| `src/desktop/Toaster.tsx` | same | Shell |
| `src/desktop/toasts.ts` | same | Shell (toast store) |
| `src/desktop/toasts.test.ts` | same | |
| `src/desktop/ConfirmDialog.tsx` | same | Shell (not listed in Part 6) |
| `src/desktop/layout.ts` | same | Shell (wide-route list; not in Part 6) |
| `src/desktop/layout.test.ts` | same | |
| `src/desktop/tokens.test.ts` | same | Guards the desktop port. Its rules constrain every desktop move (see above). |
| `src/desktop/LICENSE-BoardUI` | same | MIT attribution. Must stay next to the BoardUI-derived files. |
| `src/desktop/NotificationPopover.tsx` | same **?** | Shell (opened from Sidebar). Imports `ICON` from the notifications screen (desktop → feature). |
| `src/desktop/LedgerTable.tsx` | same **?** | Used by friends, groups and settle, so shared and it stays. Not listed in Part 6. |
| `src/desktop/Dropzone.tsx` | same **?** | `Dropzone` is used by expenses + profile; `DateInput` by expenses. Shared, so it stays. Not listed in Part 6. |
| `src/desktop/ActivityTable.tsx` | `src/features/activity/desktop/ActivityTable.tsx` **?** | Rule 5 target. Blocked by the lazy-chunk / tokens-test issues above. |
| `src/desktop/AccountSettings.tsx` | `src/features/profile/desktop/AccountSettings.tsx` **?** | Rule 5 target. Same blockers. Also imports `PREFS` from the profile screen. |

### `src/services/` (11 files)

| Current path | New path | Notes |
|---|---|---|
| `src/services/supabase.ts` | `src/infrastructure/supabase/client.ts` | `test-utils/hooks.mjs` stubs this module **by path suffix** (`/services/supabase`). That must change in the same commit, or `sync.test.ts` loads the real client. |
| `src/services/sync.ts` | `src/infrastructure/sync/sync.ts` | 496 lines, 17 exports, **34 of the app's 38 Supabase calls**. Phase 3 moves those whole functions into `repositories/*.repo.ts`. Imports `notify` from `components/ui` (infrastructure → shared UI, a direction Part 7 doesn't cover). |
| `src/services/sync.test.ts` | `src/infrastructure/sync/sync.test.ts` | Uses the test hooks. |
| `src/services/assistant.ts` | `src/infrastructure/assistant/assistant.ts` **?** | Makes 3 Supabase calls: `functions.invoke('parse-expense')` and 2× `from('ai_expense_sessions').insert`. Rule 11 sends them to a repository, but Part 6 lists no assistant repo. |
| `src/services/ocr.ts` | `src/infrastructure/ocr/index.ts` | **Final:** pure rename. It stays the native + TypeScript entry; `index.native.ts` / `ocr.types.ts` would need code pulled out of it, so they are Part 6 `*`. |
| `src/services/ocr.web.ts` | `src/infrastructure/ocr/index.web.ts` | **Final:** pure rename. |
| `src/services/paymentQr.ts` | `src/infrastructure/share-image/index.ts` | **Final:** one file (owner decision 5). It is the generic save / share image code (expo-file-system, expo-media-library, expo-sharing); its web path branches on `Platform.OS` inside the adapter. |
| `src/services/prefill.ts` | `src/features/expenses/prefill.ts` **?** | Imported by AddExpense, ScanReceipt, Assistant **and** `utils/assistantDraft.ts` (type `ExpensePrefill`). If `assistantDraft` goes to `core/`, core would import a feature, against Rule 3. |
| `src/services/testing/fakeServer.mjs` | `src/test-utils/fakeServer.mjs` | |
| `src/services/testing/hooks.mjs` | `src/test-utils/hooks.mjs` | Resolves `src/` from its own location (`../..`), which becomes `..` after the move. Matches the `/services/supabase` and `/components/ui` suffixes. Only resolves **relative** imports, so `@/…` imports won't resolve under `node --test` (see "Plan vs this codebase"). |
| `src/services/testing/stubs.mjs` | `src/test-utils/stubs.mjs` | |

### `src/store/` and `src/types/` (6 files)

| Current path | New path | Notes |
|---|---|---|
| `src/store/index.ts` | `src/store/index.ts` **?** | Part 6 shows three stores (`sessionStore`, `workspaceStore`, `preferencesStore`). Today it's one Zustand store, and splitting it is a logic change. Proposal: keep it as one file and make the split a follow-up. |
| `src/store/demoData.ts` | `src/demo/demoData.ts` | Part 6 calls it `demoWorkspace.ts`. `store/index.ts` imports it, so it's on a production path (Part 6 says never). |
| `src/store/demoData.test.ts` | `src/demo/demoData.test.ts` | |
| `src/store/demoQr.ts` | `src/demo/demoQr.ts` | |
| `src/store/demoReceipt.ts` | `src/demo/demoReceipt.ts` | Imported by `ScanReceiptScreen` and by `utils/receiptParser.test.ts`, so a `core/` test would import `src/demo/`. |
| `src/types/index.ts` | **?** | No home in Part 6. Pure types used by every layer, including `core/` (39 importers). Proposal: `src/core/types.ts`, since core can only import core. |

### `src/utils/` (42 files; each test moves with its source)

| Current path | New path | Notes |
|---|---|---|
| `src/utils/splitCalculator.ts` (+ `.test.ts`) | `src/core/splitting/splitCalculator.ts` | Already contains `allocate()` (largest-remainder). Part 2 says don't create `allocate.ts` yet. |
| `src/utils/itemSplit.ts` (+ `.test.ts`) | `src/core/splitting/itemSplit.ts` | |
| `src/utils/currency.ts` (+ `.test.ts`) | `src/core/money/currency.ts` | Also holds `formatMoney` (display) and `minorToInput`. Rule 7 wants display formatting in `shared/formatters`; splitting the file is a follow-up. |
| `src/utils/balances.ts` (+ `.test.ts`) | `src/core/balances/balances.ts` | |
| `src/utils/debtSimplifier.ts` (+ `.test.ts`) | `src/core/debt-simplification/debtSimplifier.ts` | |
| `src/utils/settlements.ts` (+ `.test.ts`) | `src/core/settlements/settlements.ts` | |
| `src/utils/expenseParser.ts` (+ `.test.ts`) | `src/core/parsing/expenseParser.ts` | Imports `categories`. |
| `src/utils/receiptParser.ts` (+ `.test.ts`) | `src/core/parsing/receiptParser.ts` | Its test imports `store/demoReceipt`. |
| `src/utils/syncMerge.ts` (+ `.test.ts`) | `src/core/sync/syncMerge.ts` | |
| `src/utils/insights.ts` (+ `.test.ts`) | `src/core/insights/insightsCalculator.ts` (+ `insightsCalculator.test.ts`) | Renamed per Part 6. README line 126 names the old path. |
| `src/utils/useDesktop.ts` | `src/shared/hooks/useDesktop.ts` | React hook → shared/hooks (Phase 2 rule). |
| `src/utils/useDesktop.web.ts` | `src/shared/hooks/useDesktop.web.ts` | `DesktopViews.web.tsx` imports the `.web` file **explicitly** (for `markShellFailed`). |
| `src/utils/assistantDraft.ts` (+ `.test.ts`) | **?** | Pure logic, used only by the assistant. Imports the type `ExpensePrefill` from `services/prefill`, which the plan sends to `features/expenses`. Options: `core/parsing/` (then the prefill type must live in core) or `features/assistant/`. |
| `src/utils/categories.ts` | **?** | Pure data + `detectCategory`. Used by `core` (expenseParser), many screens, the store and demo data. No home in Part 6. Proposal: `src/core/categories/categories.ts`. |
| `src/utils/expenseForm.ts` (+ `.test.ts`) | **?** | Pure expense-form maths, used by 3 expenses screens. Rule 2 says calculations live in `core/`. Proposal: `src/core/splitting/expenseForm.ts`; alternative `features/expenses/`. |
| `src/utils/expenseSummary.ts` (+ `.test.ts`) | **?** | Pure share-text builder, used by expenses (`ShareExpense`) and profile (export). Proposal: `src/core/sharing/expenseSummary.ts`. |
| `src/utils/guestLink.ts` (+ `.test.ts`) | **?** | Pure, used only by `store/index.ts`. Proposal: `src/core/people/guestLink.ts`. |
| `src/utils/people.ts` (+ `.test.ts`) | **?** | Pure name matching, used by 5 screens, `AddPersonByName` and `assistantDraft`. Proposal: `src/core/people/people.ts`. |
| `src/utils/id.ts` | **?** | Client-side UUID v4 (used by store, screens, prefill, demo). Relevant to Rule 8. Proposal: `src/core/ids/id.ts`. Note: it uses `Math.random`, not `crypto`. |
| `src/utils/notifications.ts` (+ `.test.ts`) | **?** | Pure, but returns **route strings** (`notificationHref`, `activityHref`). Used by AppBar, desktop, Activity, Notifications, sync and store. Proposal: `src/core/notifications/notifications.ts`. |
| `src/utils/paymentQr.ts` (+ `.test.ts`) | **?** | Pure QR view model + data-URI parser. Used by the settle feature and by `services/paymentQr` (infrastructure can't import features). Proposal: `src/core/payment-qr/paymentQr.ts`. Its test reads `../services/paymentQr.ts` **by path**, so that string must be updated. |
| `src/utils/recovery.ts` (+ `.test.ts`) | **?** | Pure recovery-link parser. Used by `ResetPasswordScreen` **and** `services/sync`, so it can't live in `features/auth`. Proposal: `src/core/auth/recovery.ts`. README line 142 names the old path. |
| `src/utils/recurrence.ts` (+ `.test.ts`) | **?** | Pure, used only by the store. Proposal: `src/core/recurrence/recurrence.ts`. |

**Totals:** 138 files mapped. 23 app, 21 screens, 17 components, 18 desktop, 11 services, 5 store, 1 types, 42 utils (19 source + test pairs, shown as "+ `.test.ts`"). **40 files are marked ?** (test files counted), plus one proposed new route (`app/index.tsx`).

---

## 1.5 Everything that refers to a path

| File | Current value | Effect of the move |
|---|---|---|
| `tailwind.config.js` → `content` | `['./src/**/*.{ts,tsx}']`. **For native builds** it also excludes `'!./src/desktop/**'` and `'!./src/**/*.web.{ts,tsx}'` (keeps web-only classes out of the iOS/Android style table) | The glob already covers new folders. If feature desktop views move to `features/<x>/desktop/`, the native exclusion no longer matches them. |
| `tsconfig.json` | `"paths": { "@/*": ["./src/*"] }` **already present**, no `baseUrl`. `include`: `**/*.ts`, `**/*.tsx`, `nativewind-env.d.ts`. `allowImportingTsExtensions: true` | The alias exists but is **used 0 times**. Adding `baseUrl` (Phase 1) **breaks `tsc` on TypeScript 6.0.3**: `error TS5101: Option 'baseUrl' is deprecated`. Verified in a scratch config. |
| `babel.config.js` | `babel-preset-expo` (jsxImportSource nativewind) + `nativewind/babel`. No module-resolver, no paths | `@/` relies on Expo's built-in tsconfig-paths support in Metro (to confirm in Phase 1). |
| `metro.config.js` | `withNativeWind(getDefaultConfig(__dirname), { input: './global.css' })` | `global.css` stays at the root. No src paths. |
| `eslint.config.js` | `eslint-config-expo/flat`, `ignores: ['dist/*']` | No paths. Part 11 rules get added here. |
| `package.json` → `test` | `node --test 'src/**/*.test.ts'` | Finds tests anywhere under `src/`. The count must stay 139. |
| `package.json` → `test:db` | `node supabase/rls.test.mjs` | Phase 5 moves it to `supabase/tests/`. Note that `rls.test.mjs` reads `./schema.sql` and `./migrations/` **relative to its own location** (`new URL(..., import.meta.url)`), so it breaks if moved without updating those. |
| `package.json` → `test:live` | `node --env-file=.env supabase/live.test.mjs` | Same Phase 5 move. |
| `package.json` → `build:apk`, `ios:prebuild`, `android`, `ios`, `db:start`, `db:reset` | No src paths. `build:apk` does `cd android` | Unaffected. |
| `src/services/testing/hooks.mjs` | `SRC = path.resolve(here, '../..')`. Stubs `/services/supabase` and `/components/ui` by suffix | **Must change** when `services/supabase`, `components/ui` or `testing/` move. |
| `src/utils/paymentQr.test.ts:47` | `fs.readFileSync(new URL('../services/paymentQr.ts', import.meta.url))` | **Must change** when either file moves. |
| `src/desktop/tokens.test.ts` | Scans `src/desktop/` (tokens + BoardUI header) and all of `src/` (non-`.web` files must not import a `/desktop` path) | Constrains every desktop move (see 1.4). |
| `src/components/DesktopViews.web.tsx`, `DesktopShell.web.tsx` | `import('../desktop/Shell')`, `'../utils/useDesktop.web'` | Must change with their targets. |
| `app.json` | `icon`, `adaptiveIcon.*`, `web.favicon` → `./assets/…`. Plugins: `expo-router`, `expo-image-picker`, `expo-sharing`, `expo-media-library`. No src paths | Unaffected. Expo Router uses its default root `src/app`. |
| `eas.json` | Profiles `development`, `preview` (APK / iOS simulator), `production`. **No npm scripts or paths referenced** | Unaffected. |
| `.github/workflows/*` | **Does not exist** (no CI in this repo) | Nothing to update. Part 11's CI section would be new work. |
| `supabase/config.jsonc` | Supabase CLI config (JSONC, **not** `config.toml` as Part 6 shows) | — |
| `README.md` | Lines 13–16 (test/test:db descriptions), 59 (`supabase/migrations/`), 100 `src/utils/receiptParser.ts`, 104 `src/utils/expenseParser.ts`, 126 `src/utils/insights.ts`, 128 `src/utils/expenseSummary.ts`, 142 `src/utils/recovery.ts`, 153–167 the whole **Layout** tree (`app/ screens/ components/ store/ services/ utils/ desktop/ types/`), 159 `ui.tsx`/`Charts.tsx`, 166 `supabase/schema.sql`, `supabase/functions/parse-expense`, 171 `src/components/DesktopViews(.web).tsx`, `src/desktop/`, `src/desktop/LICENSE-BoardUI` | Update in Phase 5. |
| `SETUP.md` | No source paths (only `~/Desktop/splitwise/SplitEase`, `.env`, `.env.example`) | Unaffected. |
| `AGENTS.md` | Line 28: `src/app/` (routes). Line 39: `ios/`, `android/`, `app.json` | Still correct after the move. Part 10 gets appended in Phase 6. |

---

## 1.6 Native folder check

`android/` and `ios/` are **already gitignored** (`.gitignore`: `/ios`, `/android`) and **not tracked** (`git ls-files android ios` → 0 files). So I compared the folders **on disk** with a fresh prebuild.

Method: rsync'd the repo (without `node_modules`, `.git`, `android`, `ios`, `dist`, `.expo`) to a temporary folder, symlinked `node_modules`, and ran `CI=1 npx expo prebuild --clean --no-install` (exit 0). Because the on-disk `ios/` had been through `pod install`, I then ran `pod install` (CocoaPods 1.17.0) in the copy too, and compared file by file. Build output (`build/`, `.gradle/`, `.kotlin/`, `.cxx/`, `Pods/`, `xcuserdata`, `.xcode.env.local`) was excluded. The temporary copy was deleted afterwards.

| Folder | Result |
|---|---|
| `android/` | **Identical.** Same 54 files, byte-for-byte. |
| `ios/` | **Same file list.** Identical: `Info.plist`, `PrivacyInfo.xcprivacy`, `AppDelegate.swift`, `SplitEase.entitlements`, `Podfile`, `Podfile.properties.json`, `.xcode.env` and the rest. Two files differ byte-wise, and both are explained by tooling, not hand edits: |
| ↳ `project.pbxproj` | **Identical** after normalising CocoaPods' random 24-hex object IDs and the absolute path my symlinked `node_modules` caused. No `DEVELOPMENT_TEAM`/signing team is set. |
| ↳ `Podfile.lock` | Identical after the same path normalisation, **except 5 checksums** (`ExpoModulesWorkletsAdapter`, `hermes-engine`, `ReactCodegen`, `RNReanimated`, `RNWorklets`). These are local podspecs that bake paths into their generated spec, so the symlinked location changes the hash. |

Before `pod install`, the fresh prebuild differed in `Info.plist` (one extra key, `RCTNewArchEnabled = true`, plus tab-vs-space indentation), `project.pbxproj` (Pods wiring) and an extra `PrivacyInfo.xcprivacy`. All of these are written by React Native's CocoaPods scripts (`new_architecture.rb`, `privacy_manifest_utils.rb`), which matches the on-disk timestamps (all four files at 2026-12-07 21:26, together with `Podfile.lock`).

**Conclusion: no hand edits found.** The folders are regenerable from `app.json`. The Phase 5 `.gitignore` step for them is already done, and `git rm --cached` has nothing to remove.

Prebuild warnings, for information: `ios.backgroundColor` and `userInterfaceStyle` need `expo-system-ui` to take effect.

---

## 1.7 Tools

| Tool | Result |
|---|---|
| Supabase CLI | **Available**: `/opt/homebrew/bin/supabase`, version 3.5.0 |
| Docker | **CLI installed** (29.7.2, Docker Desktop, context `desktop-linux`, socket `~/.docker/run/docker.sock` present), but **the daemon does not respond**: `docker info` and `docker version` hung for over 120 s and were stopped. `db:types` / `db:dump` won't work until Docker Desktop is running. Per 1.7, drift protection stays on PGlite, which is already how the existing drift check works. |
| CocoaPods | 1.17.0 (used for the native check) |
| `@/` alias on web and native | **Proved during the phases** (updated after the second review): every phase's `npm run build:web` resolved it (web); `npx expo export -p android` after Phases 2 and 5 and `-p ios` after Phase 3 succeeded with `@/` imports in use (native). The test loader resolves it for `node:test` since Phase 1. |

---

## Plan vs this codebase (for the owner)

1. **A schema-drift test already exists.** `supabase/rls.test.mjs` lines 24–45 build PGlite from `schema.sql` and from all 10 migrations, then compare columns, constraints, RLS policies, functions (by source hash), triggers, indexes, grants, column grants and storage buckets. It exits on any difference. Phase 5's new `schema-drift.test.mjs` would duplicate it. The baseline DB count is 270 + 1 drift = 271 PASS lines.
2. **Phase 1 `baseUrl` breaks the typecheck on TS 6.0.3** (TS5101). The `@/*` path is already in `tsconfig.json` without it.
3. **`@/` imports won't resolve in unit tests.** `node --test` uses `src/services/testing/hooks.mjs`, which only resolves relative specifiers, and `core/` tests run with no hooks at all (plain Node type-stripping). Phase 2's "update all imports to `@/core/...`" needs a test-loader change first, or relative imports kept inside `core/`.
4. **`android/`, `ios/` and `dist/` are already gitignored and untracked.** Phase 5's `.gitignore` / `git rm --cached` steps have nothing to do.
5. **There is no `.github/workflows/`.** Nothing in CI to protect. Part 11's CI section would be new work.
6. **`services/paymentQr.ts` is the share-image adapter**, not a QR reader/generator. `html2canvas-pro` is never imported by app code; `react-native-view-shot` uses it internally on web. The only `captureRef` call is inside the `ShareExpense` component, with a `Platform.OS` option.
7. **Desktop views live in one lazy chunk** behind `desktop/Shell.tsx`, and `desktop/tokens.test.ts` guards that layout. Rule 5's `features/<x>/desktop/` conflicts with both the chunking and the test (see 1.4).
8. **Supabase config is `supabase/config.jsonc`**, not `config.toml`. There is no `seed.sql`.
9. **Part 6 names files that don't exist**, and creating them would mean extracting code rather than moving it: `BalanceSummary`, `useExpense.ts`, `expenses.types.ts`, `useSession`, the three split stores, `DesktopLayout.tsx`, `infrastructure/media/`, `infrastructure/persistence/`, `shared/formatters/`, `shared/constants/`, `docs/business-rules/*`, `overview.md`, `data-flow.md`. These aren't marked `*`, so the plan expects them during the move.
10. **No home in Part 6** for `types/`, `categories`, `id`, `people`, `guestLink`, `recurrence`, `recovery`, `notifications`, `paymentQr` (utils), `expenseForm`, `expenseSummary` or `assistantDraft`. See the `?` rows.
11. **Demo data is on production paths**: `store/index.ts` (demo workspace) and `ScanReceiptScreen` (sample receipt) import it. A move can't satisfy Part 6's "never imported by production code paths".
12. **Supabase queries in screens**: only one, `ResetPasswordScreen.tsx:40` (`supabase.auth.signOut()`). The other 37 calls are in `services/sync.ts` (34) and `services/assistant.ts` (3).
13. **Remaining `Platform.OS` uses** (Rule 6 context): `AccountScreen:25`, `AddExpenseScreen:141,232`, `ScanReceiptScreen:44,104,110`, `AssistantScreen:102`, `LoginScreen:58`, `ExpenseDetailScreen:45`, `SettleUpScreen:73`, `PaymentQrEditor:41`, `ShareExpense:44,47`, `ProfileEditor:33`, `ui.tsx:234,244`, `services/paymentQr.ts:36,55`. Most are `KeyboardAvoidingView` behaviour or web image-picker handling, not adapter candidates.

## Owner decisions needed (answered: see "Owner decisions" below)

1. Homes for the 40 `?` files: accept the proposals above or choose others.
2. Desktop: keep feature desktop views in `desktop/` (and adjust Rule 5), or change the lazy-chunk design and `tokens.test.ts`. The second option would be a logic change plus a test change.
3. Skip the Phase 1 `baseUrl` step? It isn't needed and breaks `tsc`.
4. How to make `@/` imports work under `node --test` (test-loader change), or keep relative imports in `core/`.
5. Drop Phase 5's new drift test because one exists, or move the existing check into `supabase/tests/schema-drift.test.mjs`. Moving it changes the DB count split but not the total.
6. `(auth)` route group and `app/index.tsx`: do them, or keep the routes where they are?
7. Renames named by Part 6: `AddFriendScreen` → `NewFriendScreen`, `Shell` → `DesktopLayout`, `demoData` → `demoWorkspace`?
8. Part 6 files that would need extraction (item 9 above): defer them to follow-ups?

## Owner decisions (after Part 1)

The plan (`folder-structure.md`, Parts 3, 5, 6, 10, 11, plus the matching lines in Parts 2 and 7) was amended to match these.

**Mismatches**
1. **Drift test:** keep the existing check in `rls.test.mjs`; no new `schema-drift.test.mjs`. **Baseline DB count is 271** (270 RLS + 1 drift).
2. **`baseUrl`:** not added. The existing `@/*` alias stays as it is.
3. **`@/` in tests:** inside `src/core/` imports are always relative. In Phase 1 the `node:test` loader is extended to resolve `@/` for tests outside core (a tooling change). Counts must stay 139 and 271.
4. **Desktop:** the current architecture stays. All desktop UI, feature views included, stays in `src/desktop/` as one lazy web-only chunk. New **Rule 5**: "All desktop-only UI lives in src/desktop/. desktop/ may import a feature's public index.ts (hooks/data); features never import desktop/." ESLint updated to match.
5. **`services/paymentQr.ts`** → `infrastructure/share-image/` as **one file** (no `.native`/`.web` split). `infrastructure/payment-qr/` is removed from the plan.
6. **No CI, `config.jsonc`, no `seed.sql`:** the tree now matches the repo. All CI steps are skipped. Follow-up: set up a GitHub Actions workflow (lint, typecheck, unit, DB, web build).
7. **Part 6 files that don't exist** are all marked `*` (follow-up). They are never created by pulling code out of existing files during the move.
8. **Demo data** moves to `src/demo/` anyway. The rule becomes "demo data is only imported through one documented entry point" (`src/demo/index.ts`). Follow-up: isolate demo data from the store and the receipt scanner.
9. **Docker:** not needed for Phases 2–6. The owner starts Docker Desktop before `db:types` is needed.

**Files marked ?**
- The **12 helpers** (incl. `types/`): the proposed `core/` home, for each that passes Rule 3. Any that fail go to the one feature that uses them (or `shared/`), listed here. Domain types → `src/core/types/`.
- **Desktop files** stay in `src/desktop/` (decision 4); regroup inside it only if it's a pure move.
- **login / reset-password:** the screens move to `features/auth/`; the route files stay where they are. The `(auth)` group is a follow-up.
- **`AddFriendScreen`** keeps its name (plan updated).
- **`store/index.ts`** stays where it is.
- **`services/assistant.ts`** → `infrastructure/assistant/`.
- **`services/prefill.ts`** → `features/expenses/prefill.ts`. Checked: it does **not** call Supabase (it imports only types and `uid`).

**Review agent:** after Phase 6, launched as planned against the amended plan, with these changes: DB count 271; the drift test is the existing one in `rls.test.mjs`; every CI/workflow check skipped; Rule 5 is the new desktop rule.

### Resolved homes for the `?` files

| Current path | New path | How it was decided |
|---|---|---|
| `src/types/index.ts` | `src/core/types/index.ts` | Decision: domain types in core |
| `src/utils/categories.ts` | `src/core/categories/categories.ts` | Passes Rule 3 (imports only types) |
| `src/utils/id.ts` | `src/core/ids/id.ts` | Passes Rule 3 (no imports) |
| `src/utils/people.ts` (+ test) | `src/core/people/people.ts` | Passes Rule 3 |
| `src/utils/guestLink.ts` (+ test) | `src/core/people/guestLink.ts` | Passes Rule 3 |
| `src/utils/recurrence.ts` (+ test) | `src/core/recurrence/recurrence.ts` | Passes Rule 3 |
| `src/utils/recovery.ts` (+ test) | `src/core/auth/recovery.ts` | Passes Rule 3 |
| `src/utils/notifications.ts` (+ test) | `src/core/notifications/notifications.ts` | Passes Rule 3 |
| `src/utils/paymentQr.ts` (+ test) | `src/core/payment-qr/paymentQr.ts` | Passes Rule 3 |
| `src/utils/expenseForm.ts` (+ test) | `src/core/splitting/expenseForm.ts` | Passes Rule 3 |
| `src/utils/expenseSummary.ts` (+ test) | `src/core/sharing/expenseSummary.ts` | Passes Rule 3 |
| `src/utils/assistantDraft.ts` (+ test) | **`src/features/assistant/assistantDraft.ts`** | **Fails Rule 3**: it imports the `ExpensePrefill` type from `prefill`, which moves to `features/expenses`. Only the assistant uses it. |
| `src/components/DesktopShell(.web).tsx`, `DesktopViews(.web).tsx` | `src/shared/components/` | Not in `src/desktop/`: features import `DesktopViews`, and Rule 5 forbids features importing `desktop/`. `tokens.test.ts` also requires every file in `src/desktop/` to carry the BoardUI header. They are bridges (native no-op / lazy loader), not desktop UI. |
| `src/desktop/*` (all `?` rows) | same | Decision 4 |
| `src/screens/LoginScreen.tsx`, `ResetPasswordScreen.tsx` | `src/features/auth/` | Routes `app/login.tsx`, `app/reset-password.tsx` stay |
| `src/screens/AddFriendScreen.tsx` | `src/features/friends/AddFriendScreen.tsx` | Name kept |
| `src/store/index.ts` | same | Decision |
| `src/services/assistant.ts` | `src/infrastructure/assistant/assistant.ts` | Decision |
| `src/services/paymentQr.ts` | `src/infrastructure/share-image/index.ts` | Decision 5 |
| `src/services/prefill.ts` | `src/features/expenses/prefill.ts` | Decision (no Supabase calls) |

## Follow-up list

Items that need a logic change. **Not done during the move.** In the owner's priority order (after the reviews; the draft bug moved up to item 4):

1. **Drift check (security).** `supabase/tests/rls.test.mjs` compares columns, constraints, policies, functions (name, source hash, security definer), triggers, public indexes, grants and buckets. It does **not** compare the RLS-enabled and force-RLS flags per table, function argument/return signatures, enums, sequences or extensions. So a table missing `enable row level security` in `schema.sql` would still pass.
2. **Offline durability (Rule 8).**
   - Six online-only remote actions are never queued: `removeMemberRemote`, `updateProfileRemote`, `savePaymentProfileRemote`, `deletePaymentProfileRemote`, `setAvatarRemote`, `linkGuestRemote`.
   - The UI confirms a change before AsyncStorage has persisted it.
   - Pending changes are a persisted dirty-ID set (`store/index.ts`), not an operation outbox.
3. **Money (Rule 7).**
   - Float exchange rates: `Number(rateText)` in `AddExpenseScreen`, `fxRate`'s `toPrecision(6)`, and `convertAmount` (float rate × `Math.round`).
   - `receiptParser` fractional quantity × price can produce non-integer minor units; `itemSplit` uses decimal quantities.
   - `expenses.repo.ts` `unit_price: Math.round(price / quantity)`.
   - `Number()` on DB amounts in `sync.repo.ts`.
   - The CSV export's `(x/100).toFixed(2)` (`AccountScreen`) and the percent `toFixed(3)` (`AddExpenseScreen`).
   - `Charts.tsx` formatting, the demo data's float maths, and `formatMoney` living in `core/` (display belongs in `shared/formatters`).
4. **Draft bug (assistant).** `features/assistant/AssistantScreen.tsx:52`: the `useMemo` that builds the draft lists `users`, `groups` and `me` (the parts of `ctx`, which is a new object every render), but not `defaultCurrency`, which is also in `ctx`. So the draft may not recompute when the default currency changes. The line has `eslint-disable-line react-hooks/exhaustive-deps` (pre-existing on main). Check it and fix the dependency list.
5. **IDs.** Replace `Math.random` IDs (`core/ids/id.ts`) with crypto-random UUIDs.
6. **Rule 11 and layering exceptions** (all marked `eslint-disable-next-line … -- follow-up:`):
   - `infrastructure/assistant/assistant.ts`: 3 Supabase calls (`functions.invoke('parse-expense')`, 2× `from('ai_expense_sessions').insert`) plus its client import. Move them into `repositories/assistant.repo.ts`.
   - `features/auth/LoginScreen.tsx` imports the client only to check `supabase !== null`. Needs an `isConfigured()` in a repository.
   - `features/auth/ResetPasswordScreen.tsx` calls `supabase?.auth.signOut()` inline. Needs a function in `auth.repo.ts`.
   - `repositories/sync.repo.ts` and `repositories/expenses.repo.ts` import `notify` from `shared/components/ui`. Replace it with returned results or an event.
7. **Platform adapters.** Each of these picks a different implementation on web and native, so it belongs behind an adapter in `infrastructure/` (amended Rule 6):
   - Move `ShareExpense`'s `captureRef` result-format check into the share-image adapter.
   - OCR `index.native.ts` + `ocr.types.ts` (Part 6 `*`).
   - `features/profile/AccountScreen.tsx` `exportFile`: web downloads a file (`document.createElement('a')`, `Blob`, `URL.createObjectURL`); native opens the share sheet (`Share.share`).
   - `shared/components/ui.tsx` `confirm` / `notify`: web uses `window.confirm` / `window.alert` (or the desktop dialogs); native uses `Alert.alert`.
8. **React warnings on web** (from existing code, seen in the Phase 4 smoke test): a `<button>` inside a `<button>` (a pressable inside a list `Card`), and a stray text node inside a `<View>`.
9. **Isolate demo data** from the store and the receipt scanner. `store/index.ts` and `features/expenses/ScanReceiptScreen.tsx` import `@/demo`. `core/parsing/receiptParser.test.ts` imports `src/demo/demoReceipt.ts` directly (marked `eslint-disable`), because plain Node can't load `src/demo/index.ts`.
10. **CI.** Add a GitHub Actions workflow (lint, typecheck, unit, DB, web build).
11. **Routes and coverage.** The `(auth)` route group with its own `_layout` (plus the `app/index.tsx` redirect, if still wanted), the `account` → `profile` rename with a redirect, and a coverage threshold on `src/core/**`.

Also open (not ranked by the owner):

- Split `store/index.ts` into session / workspace / preferences stores.
- The Part 6 files marked `*` that need code pulled out of existing files.
- `expo-system-ui` for `ios.backgroundColor` / `userInterfaceStyle` (prebuild warning).
- Remaining `Platform.OS` uses that are small UI tweaks, allowed by the amended Rule 6:
  - `KeyboardAvoidingView` behaviour: `AssistantScreen`, `LoginScreen`, `AddExpenseScreen`, `ExpenseDetailScreen`, `ScanReceiptScreen`, `SettleUpScreen`
  - text only: `ScanReceiptScreen`, `ShareExpense`
  - image-picker `base64` on web plus a data-URL conversion: `AddExpenseScreen`, `ScanReceiptScreen`, `ProfileEditor`, `PaymentQrEditor`. These are borderline: the same library on both, but the conversion is duplicated four times, and the planned `infrastructure/media/` adapter (Part 6 `*`) would hold it.
  - inside the share-image adapter (2)

  The uses that pick different implementations are in item 7.
- Lint coverage of dynamic `import()` (corrected after the second review; the earlier note here was wrong):
  - `import/no-restricted-paths` **does** check dynamic `import()` with a string-literal specifier, so every path boundary covers both forms. The reviewer's probes confirmed this for features, infrastructure and the client.
  - `no-restricted-imports` (package bans) only sees static imports, so dynamic `import('@supabase/…')` is banned separately with `no-restricted-syntax`, everywhere outside `repositories/`.
  - In `core/`, dynamic imports must be string literals (also `no-restricted-syntax`), and the allowlist applies to them too.

## Phase results

| Phase | Commit | Lint | tsc | Unit | DB (RLS + drift) | Web build |
|---|---|---|---|---|---|---|
| Baseline | `388778e` | 0 / 0 | pass | 139 | 270 + 1 | pass |
| Amend plan | `8479d53` | (docs only) | | | | |
| 1 Tooling | `9b397cd` | 0 / 0 | pass | 139 | 271 | pass |
| 2 core | `aefc97c` | 0 / 0 | pass | 139 | 271 | pass (+ Android export) |
| 3 infrastructure | `574eb88` | 0 / 0 | pass | 139 | 271 | pass (+ iOS export; web OCR + QR screen checked) |
| 4 shared | `09b4fa0` | 0 / 0 | pass | 139 | 271 | pass |
| 4 features (12 commits) | `ada4f12` … `2e48e39` | 0 / 0–5 warnings | pass | 139 | 271 | pass |
| 4 fix-up | `305664e` | 0 / 2 warnings | pass | 139 | 271 | pass (all 22 routes render on web) |
| 5 clean-up | `2f1c7d7` | 0 / 2 warnings | pass | 139 | 271 | pass (+ Android export) |
| 6 rules on | `a49497d` | 0 errors / 0 warnings (rules = error) | pass | 139 | 271 | pass |
| Review fixes + rule amendments ([0002](../decisions/0002-rule-amendments-after-review.md)) | `aaf4ebb` | 0 / 0 (path-based rules, as errors) | pass | 139 | 271 | pass |

**Final counts:** 139 unit tests, 271 DB checks (270 RLS + 1 drift), 0 lint errors / warnings with the Part 11 rules as errors. Remaining `eslint-disable` lines: **7**, all with a reason and on the follow-up list:
  - `features/assistant/AssistantScreen.tsx` (react-hooks, pre-existing; `defaultCurrency` not in deps)
  - `features/auth/LoginScreen.tsx`, `features/auth/ResetPasswordScreen.tsx`, `infrastructure/assistant/assistant.ts` (Rule 11)
  - `infrastructure/supabase/repositories/sync.repo.ts`, `expenses.repo.ts` (infrastructure → UI)
  - `core/parsing/receiptParser.test.ts` (Rule 3 / demo; `import/no-restricted-paths` only, since the `core/` allowlist accepts its relative path and the path zone catches the escape)

  (The count of 2 written at Phase 6 was wrong: it missed the pre-existing `AssistantScreen` line.)

### How the move was done

- Every move is a `git mv`. Imports were rewritten by a script that resolves each specifier against the file's old location and writes the new one: relative inside `core/` and inside one feature / infrastructure area, `@/…` elsewhere, and `@/features/<x>` (its `index.ts`) across features. Each feature `index.ts` exports only what routes, `desktop/` or other features import.
- `sync.ts` was split into `infrastructure/supabase/repositories/*.repo.ts` by whole top-level blocks. The only body change is `export` on six helpers now used across files (`db`, `check`, `colorFor`, `pushExpense`, `uploadReceipt`, `signAvatars`); a line-by-line comparison showed no other line changed. Functions sharing module state stay together in `sync.repo.ts` (`running`, `settingsSaves`). The scheduler and its triggers stay in `infrastructure/sync/sync.ts`.
- Path strings that aren't imports were updated by hand: `paymentQr.test.ts`'s `new URL(...)` to the share-image service, `test-utils/hooks.mjs` (`SRC`, the client stub suffix), `supabase/tests/rls.test.mjs` (`../schema.sql`, `../migrations/`), npm `test:db` / `test:live`.
- `src/config/env.ts` holds the 5 existing `EXPO_PUBLIC_*` reads (now module constants; Expo inlines them at build time, so behaviour is the same).
- Docker was not needed; `db:types` / `db:dump` are added but not run.

