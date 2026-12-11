# SplitEase

Offline-first expense splitting app built with Expo SDK 58, React Native, TypeScript, NativeWind, Zustand and AsyncStorage, with Supabase cloud sync. There are no ads and no daily limits.

**New here? Follow the step-by-step [SETUP.md](SETUP.md) guide** (no tech experience needed).

To try it without setting anything up, tap **✨ Explore Demo Workspace** on the login screen. It loads 6 people plus 2 guests, 5 groups, multi-currency expenses (USD and EUR expenses in NPR/INR groups), all 6 split modes (including a demo itemised bill), multiple payers, recurring bills, comments and settlements. Demo-only data is labelled as such: a payment waiting for you to confirm, one waiting for someone else, sample notifications of every kind (marked “demo”), and a sample payment QR (a placeholder picture, not a real code).

## Commands

```bash
npm install
npm test                 # unit tests: splits, item split, receipt + expense parsers, assistant drafts, debt simplifier, balances, currency, settlements, guests, payment QR,
                         # insights, expense share summary, notifications, password-reset links (node:test)
npm run test:db          # schema + RLS + storage-policy suite in in-memory Postgres (PGlite), 271 checks (270 + the drift check);
                         # also fails if supabase/schema.sql drifts from supabase/migrations
npm run typecheck
npx expo start           # dev server (press i = iOS sim, a = Android, w = web)
```

## Builds for internal QA

**Production builds** (iPhone over USB, signed Android APK, web on Vercel, all on one hosted Supabase project) are in **[docs/MULTI-PLATFORM-BUILD-GUIDE.md](docs/MULTI-PLATFORM-BUILD-GUIDE.md)**: `npm run ios:install`, `npm run build:apk` + `npm run android:install`, `npm run build:production`. They read only `.env.production` and refuse a local backend.

### Android APK
`npm run build:apk` builds a release APK signed with your upload keystore (setup in the guide, section 6) into `android/app/build/outputs/apk/release/app-release.apk`; `npm run android:install` installs it with `adb install -r`.

You can also build in the cloud: `npx eas-cli@latest build -p android --profile preview` (this needs `eas login`).

### iOS in Xcode
```bash
npx expo prebuild -p ios        # also runs pod install
open ios/SplitEase.xcworkspace  # always the .xcworkspace, not .xcodeproj
```
In Xcode, pick a simulator and press ▶. To run on a physical iPhone, go to Signing & Capabilities, choose your Team, and change the bundle id if it clashes. Debug builds need Metro running (`npx expo start`). Release builds (Product → Scheme → Edit Scheme → Run → Release) bundle the JS and run standalone.

### Web app (and iOS "Add to Home Screen")
```bash
npm run build:web                # → dist/  (static SPA + PWA manifest; uses .env, for production use npm run build:production)
npx serve dist -s                # or any static host: Netlify, Vercel, S3, Supabase Storage
```
On an iPhone, open the URL in Safari, then Share → **Add to Home Screen**. It runs full-screen with its own icon. Any static host works if it rewrites unknown paths to `/index.html`; `vercel.json` does this for Vercel (guide, section 7).

## Cloud sync (Supabase)

**Local (Docker, no account):**
```bash
brew install supabase/tap/supabase
npm run db:start            # runs supabase/migrations on first start; API on :54421, Studio on :54423
supabase status -o env      # copy API_URL and PUBLISHABLE_KEY into .env as below
npm run test:live           # two-account round trip against the running server
```
Ports are moved up by 100 from Supabase's defaults so this can run next to another local Supabase project. On the Android emulator, use `http://10.0.2.2:54421` as the URL. `127.0.0.1` there means the emulator itself.

**Hosted:**
1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor (or `supabase link` + `supabase db push`). It sets up the tables, RLS, helper functions and the private `receipts`, `payment-qr`, `avatars` and `group-photos` storage buckets. An existing project only needs the migrations in `supabase/migrations/` it has not run yet (`supabase db push` does this).
2. Copy `.env.example` to `.env` and fill in the URL and publishable (anon) key.
3. Restart `npx expo start`. Email/password sign-up and sign-in now work.

How sync works:
- Local changes are tracked as "dirty" ids. They are pushed about 1.5 s after an edit, then the server state is pulled.
- Sync also runs on app start and whenever the app returns to the foreground. A failed sync retries every 30 s. **Account → Sync now** forces one.
- Each expense is written by the `save_expense` database function, so the expense, its payers and its splits are saved in one transaction. The server checks group membership and that payers and splits add up to the total.
- A row edited while a sync is in flight stays dirty and goes out in the next round, so the edit isn't lost.
- Edits show up instantly (optimistic UI). If the server *rejects* an expense (a permission or validation error), it is rolled back to the server copy and you're told. If the server just can't be reached, the change stays on the device and retries.
- A cloud account's first load shows a skeleton of the screen. If that first sync fails, the lists say so and offer a retry instead of looking empty.
- Logging out syncs first and only warns if some changes still couldn't be pushed.

In cloud mode a *friend* is looked up by the email of their SplitEase account. Someone without an account can be added as a **guest** instead (works offline and in cloud mode, synced like any other row).

## Guests, payments and payment QR

**Guests** (`guest_profiles`): people without an account. Each guest has a permanent uuid, a display name and an optional note (phone, how you know them).
- Guests can be group members, payers, people in a split, and either side of a payment. Every participant row (`group_members`, `expense_payers`, `expense_splits`, settlement `from`/`to`) has a `user_id` *or* a `guest_id`, enforced by `CHECK (num_nonnulls(user_id, guest_id) = 1)`. In the app both live in one id space, so balances and debt simplification treat guests like anyone else.
- People are **never merged by name**. Adding someone by name (Add person, New group, an expense's "Someone not listed?") lists everyone who already goes by that name with what tells them apart (email, or "Guest · note · added by you") and lets you pick, or create a new guest anyway. Pickers add the same detail when two people share a name.
- **Linking**: on a guest's page, the person who added them can link the guest to a SplitEase account (by account email). The app shows exactly which account and asks for confirmation; then `link_guest()` moves every membership, share, payment and activity mention to that account in one transaction. If the guest and the account were in the same expense, their shares are added together so totals stay exact; a payment between the two becomes a self-payment and is dropped. A payment *to* the guest (confirmed only because a guest can't confirm) goes back to **pending** for the account to confirm, and the account is notified, unless that account recorded it itself. A linked guest can't be used again.
- Visibility (RLS): a guest is visible to its creator and to people who share a group, an expense or a payment with it.

**Settlement confirmation**: payments have a status, `pending | confirmed | rejected`, plus an optional note/reference and `confirmed_at` / `rejected_at`. **Only confirmed payments change balances.**
- The debtor taps **I've paid** (a third group member: **Mark as paid**) → *pending*. Only the recipient can **Confirm** or **Reject** it (`respond_settlement()`, checked server-side). The recipient recording money they received is confirmed straight away.
- **Guest rule**: a guest has no account and can't confirm, so a payment **to a guest** is confirmed as soon as whoever records it saves it (they vouch for it); a pending payment to a guest is refused by the server. A payment **from** a guest to a registered person follows the normal rule: that person confirms it (or records it themselves).
- Activity → **Payments** shows what's waiting for your confirmation, what's waiting for others, and the full history (payer, recipient, amount, currency, date, status, note). The settle-up list shows amounts already reported but not confirmed, so nobody pays twice.

**Payment QR** (no payment gateway: SplitEase never moves money): Account → *Your payment QR* lets you pick a provider (eSewa, Khalti, Fonepay, bank…), the account name payers see, and upload a QR from the gallery or camera, preview, replace or remove it. In cloud mode the image goes to the private `payment-qr` bucket under `<your uid>/`; only you can write it, and only people who share a group, an expense or a payment with you can read it (`payment_profiles` has the same rule). On settle-up and on a friend's page, **View payment QR** shows the recipient's QR with **Save** (photo library; web downloads) and **Share** (native share sheet; Web Share where supported). Viewing, saving and sharing never record or change a payment; a unit test enforces that.

**Notifications**: see *Notifications and activity* below.

## Item split, receipt scanning and the expense assistant

**Everything here is free and works offline by default. No AI API, no paid service, no key in the app.**

**Split by item** (Add expense → More options → Split method → *By item*): add items with quantity and line total, tap who had each one (tap several names to share it equally, or *Custom portions* for 2 slices vs 1). Tax/VAT, service charge/tip and discount are shared in proportion to what each person had (largest-remainder rounding per extra, so it never loses a cent), or typed in by hand. Shares always add up exactly to the total; if items + tax + service − discount don't match the total you're told the difference and can use the items total. The itemised bill is stored in `expense_receipts`, `receipt_items` and `receipt_item_assignments` (written only by the `save_expense_receipt()` function, which `save_expense()` calls in the same transaction; it checks access, totals and that every assignee is part of the expense; readable by anyone who can see the expense).

**Scan a receipt** (Add expense → *Scan a receipt*): camera or gallery → preview (retake) → scan → review every line (names, quantities, prices, tax, service, discount, total, with a warning when they don't add up) → *Next: who had what* opens Add expense in item mode with everything filled in → assign people → check the per-person draft → **Confirm & add expense**. Nothing is saved before that tap. The photo is attached to the expense and synced to the private `receipts` bucket.
- Text recognition runs on the device: Google ML Kit (Android) / Apple Vision (iOS) through [`expo-text-extractor`](https://github.com/pchalupa/expo-text-extractor). It's a native module, so it works in a development or release build (`npx expo run:android|ios`, the APK/Xcode builds above, or `eas build`), **not in Expo Go**: there the app says so and you enter the items by hand. On Android, ML Kit's model is provided by Google Play services.
- On the web it uses [tesseract.js](https://tesseract.projectnaptha.com/) in the browser. The first scan downloads the open-source engine and English data from the jsDelivr CDN (free, no key), so that one needs a connection.
- `src/core/parsing/receiptParser.ts` turns OCR lines into merchant, date, items, subtotal, tax (CGST + SGST added), service charge/tip, discount, total and currency (Rs/NPR/रु, ₹/INR/GST, $, €, £). It fixes common OCR slips (`25O.OO`, `l80`, `T0TAL`), re-pairs receipts read as two columns, ignores cash/change/card lines, PAN/VAT numbers and addresses, and doesn't guess an AD date from a Bikram Sambat one. Everything it finds is a suggestion you review.
- Demo workspace: *Try a sample receipt (demo data)* runs the parser on built-in sample text, and the Pokhara Trip has a demo itemised Thakali dinner.

**Describe an expense** (Add expense → *Describe it*): type e.g. "We ordered pizza for Rs. 2,500. I had two slices, Rahul had three, and Sita had one."
- `src/core/parsing/expenseParser.ts` is a deterministic offline parser: title, amount (minor units), currency, category, date (today, yesterday, last Friday, 3 days ago, 5 Dec…), payer, people, split method (equal, portions, exact amounts), group hints ("the roommates", "Pokhara Trip group") and what's missing ("two friends" without names, no payer, no amount).
- Names are matched to your friends / the group's members: one match is used; several matches ask you to pick; no match offers to add a **guest** (never an account), created only when you confirm. All amounts are recomputed by the split calculator; the parser's numbers are only suggestions.
- The draft shows payer, people, method and each person's amount, and highlights anything missing. Then: **Confirm & Add Expense**, **Edit Split** (opens Add expense pre-filled; available once every name is someone already in your list, since new guests are only created by Confirm) or **Cancel**. Nothing is saved and no balance changes before Confirm.

### Optional: a free online LLM for the assistant

The offline parser is the default and the app works fully without this. If you want a language model to read descriptions too, use any **free** OpenAI-compatible endpoint (Groq's free tier, Google Gemini's OpenAI-compatible endpoint, an OpenRouter `:free` model, or your own Ollama). Anthropic/Claude endpoints are refused. The key lives only in Supabase Edge Function secrets:

```bash
supabase functions deploy parse-expense
supabase secrets set LLM_BASE_URL=https://api.groq.com/openai/v1 LLM_API_KEY=your-free-key LLM_MODEL=llama-3.1-8b-instant
# Gemini: LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai LLM_MODEL=gemini-2.0-flash
# Ollama (self-hosted, no key): LLM_BASE_URL=https://your-ollama-host/v1 LLM_MODEL=llama3.1
```
Then set `EXPO_PUBLIC_LLM_ASSIST=1` in `.env` (cloud accounts only; demo mode always uses the offline parser). Only the typed text is sent, never your friends list. The function asks for JSON, and the app checks every field (`validateParsedExpense`) before using it. If the function isn't configured, fails, times out or returns anything invalid, the app quietly uses the offline parser. `EXPO_PUBLIC_AI_SESSION_LOG=1` additionally logs your own sessions (text, result, confirmed/edited/cancelled) to `ai_expense_sessions`, which only you can read or delete.

## Insights, dashboard, sharing, notifications and account

**Tabs**: Groups, Friends, the central **+** (add expense), Activity, Account, Insights. Tab screens have a bell with the unread count; the Activity tab shows it as a badge.

**Dashboard** (Groups tab): owed to you, you owe and net, **one row per currency** (never added across currencies), how many groups have open balances, quick actions (add expense, new group, settle up, assistant, scan receipt) and your 4 most recent expenses and payments.

**Insights** (`src/core/insights/insightsCalculator.ts`): pick a currency; every figure uses only amounts recorded in it. Total spending (your share, what you paid), outstanding (owed to you / you owe), your share per month (last 6) and per category, total spent per group, each person's share, and the settlement history (with status). With more than one currency there is a **Combine into <display currency>** switch, which converts at the static reference rates and says so. The spending charts that used to be on Account live here now.

**Share an expense** (expense screen → *Share summary*): **Text** opens the native share sheet with title, group, total + currency, date, paid by, participants, each share, who owes whom for this expense and whether it is settled (`src/core/sharing/expenseSummary.ts`, unit-tested). **Image** captures a SplitEase-branded card with [`react-native-view-shot`](https://docs.expo.dev/versions/v58.0.0/sdk/captureRef/) (on the web via `html2canvas-pro`) and shares it; **Save** puts it in your photos (web: downloads it). Both contain only what the expense screen already shows to you: no emails, notes, comments or receipt photo.

**Notifications and activity**:
- `notifications` rows are created only by the database, never by the app: when a payment is reported to you / your payment is confirmed or rejected (`notify_settlement`), when someone adds, edits or deletes an expense you are part of (`notify_expense_activity`, fired by that change's activity row, so a retried push never notifies twice, and repeated rows for one expense leave at most one unread notification of a kind per 10 minutes; the message is built from the stored expense, not from client text) and when someone adds you to or removes you from a group (`notify_membership`). You are never notified about your own actions. You can read, mark read and delete only your own.
- **Account → Notifications**: Expenses / Groups / Payments switches. In cloud mode they are saved on your profile (`notification_prefs`) and a muted kind is never stored (`notifications_respect_prefs`); the list also hides muted kinds.
- The **Notifications** screen lists everything (unread first in bold, *Mark all read*), and a tap opens the expense, group or Payments page it is about. Demo mode reads the local store, which has labelled sample notifications.
- The Activity feed records new expenses (noting when they came from a scanned receipt), edits, deletions, comments, members added and removed, and payments reported / confirmed / rejected.

**Groups**: a group page has a **Members** tab. Anyone in the group can add people; the group's creator can remove someone once their balance in the group is exactly zero (checked by the server with `member_balance()`; you can always leave yourself) and they are on no live recurring expense there (its next occurrences would include someone outside the group: delete it or take them out first). Removing asks for confirmation. Old expenses that include a removed member stay editable and deletable by current members (`save_expense()` accepts people already on the stored expense; a delete only sets the tombstone), but nobody outside the group can be added to an expense. The app pushes only members added on this device, so a stale copy of the group can't re-add someone who was removed.

**Friends**: search your friends by name or email; add someone with an account by their exact email (profiles are not listable, so there is no name directory) or as a guest; each friend's page has the full shared history across groups. **Remove from friends** (only when you are settled up, with confirmation) hides them from your Friends list on this device; shared history stays and they come back if a new balance appears. No friends table was added: the people you share groups, expenses or payments with already define who you can see.

**Account**: edit your name, add / change / remove a profile picture (cloud: private `avatars` bucket, `<your uid>/avatar.jpg`; only you can write it, people who share something with you can read it; shown through short-lived signed URLs), display currency (saved on your profile in cloud mode: the profile is the source of truth, so **after upgrading, an existing cloud account's display currency resets to the profile's value, NPR by default, on the first sync**; set it again once), notification preferences, change password (cloud), your payment QR, export, sync and log out. In the demo workspace name, photo and preferences stay on the device.

**Password reset**: *Forgot password?* on the sign-in screen sends a reset email (`resetPasswordForEmail`). The link opens `/reset-password` (`splitease://reset-password` in the app, `<your web URL>/reset-password` on the web), which checks the link (`src/core/auth/recovery.ts` accepts only a well-formed recovery token or PKCE code) and lets you choose a new password. **Add both URLs to Supabase → Authentication → URL Configuration → Redirect URLs**, and make sure your project can send email (Supabase's built-in mailer is rate-limited; set up SMTP for real use). Local Docker Supabase catches the mail in Inbucket/Mailpit.

### What needs external credentials

| Feature | Needs |
|---|---|
| Everything in the demo workspace, insights, dashboard, sharing, offline parsing, on-device OCR | nothing |
| Sign-up / sign-in, sync, notifications from other people, profile pictures, password change | Supabase URL + publishable key in `.env` |
| Password reset emails | the above, plus the redirect URLs and an email sender configured in Supabase |
| Optional LLM for the expense assistant | a free OpenAI-compatible endpoint key, in Supabase Edge Function secrets only |

## Layout

```
src/
  app/             Expo Router routes: one-line re-exports of feature screens; _layout.tsx files hold
                   navigation-level logic (auth redirects, desktop/mobile switch, providers, start-up sync)
  features/        one folder per product area: home, groups, friends, expenses, settle, activity, insights,
                   notifications, search, assistant, profile, auth (each with an index.ts public API)
  core/            pure TypeScript business logic + tests: splitting, money, balances, debt-simplification,
                   settlements, parsing, sync merge, insights, people, notifications, payment-qr, auth, types
  infrastructure/  supabase (client + repositories: the only code meant to talk to Supabase; exceptions
                   are on the follow-up list in docs/architecture/migration-log.md), sync scheduler,
                   ocr (.web), share-image, assistant
  shared/          code used by 2+ features or by app/ layouts (ui, Text, icons, charts, AppBar, TabBar…), hooks
  desktop/         Desktop web only (>= 1024px): sidebar shell, confirm dialog, toasts, ⌘K palette, notification popover, sortable tables, stat cards, settings rail, photo dropzone (react-aria-components)
  store/           Zustand + AsyncStorage persist
  demo/            demo workspace data (import it only through src/demo/index.ts)
  config/          env.ts: the EXPO_PUBLIC_* variables
  test-utils/      node:test loader, stubs, fake Supabase server
supabase/schema.sql, supabase/migrations/, supabase/tests/ (rls + live), supabase/functions/parse-expense (optional free LLM)
```

The full plan and rules: [docs/architecture/folder-structure.md](docs/architecture/folder-structure.md).

### Desktop web

Web windows 1024px and wider get a sidebar shell, styled confirm dialogs, toasts and a ⌘K palette, a notifications popover, sortable tables for Activity, group and friend history and payment history, balance stat cards on Groups, a settings rail on Account, drag-and-drop photo upload and a native date picker in Add expense. Screens reach these through `src/shared/components/DesktopViews(.web).tsx`; the native twin renders nothing. The code lives in `src/desktop/`, is imported only from `*.web.tsx` files and loads as a separate chunk, so the Android/iOS apps and narrow web are unchanged. Those components are adapted from [BoardUI](https://github.com/BoardUI/boardui) (MIT, see `src/desktop/LICENSE-BoardUI`), restyled with SplitEase's own Tailwind tokens.

## Money rules

- Every amount is an **integer in minor units** (paisa/cents). Floats are never used for money.
- `allocate()` uses the largest-remainder method, so leftover cents go deterministically to the largest fractional parts (ties go to input order), and the parts always add up to the total.
- An expense in a foreign currency is validated in the currency it was entered in, then converted to the group's base currency with `allocate(baseTotal, parts)`, so conversion never loses a cent.
- The debt simplifier is a greedy min-cash-flow solver. It always settles the largest debtor against the largest creditor (ties broken by id) and needs at most n−1 transfers. It is fuzz-tested to always net out to exactly zero.

## Known limits (deliberate)

- FX rates are static reference values that pre-fill an editable field. Live rates would need an API.
- Sync conflicts are resolved as last-push-wins per row. There is no field-level merge.
- Repeating expenses are generated only on their creator's devices, with an ID derived from the date, so several devices never double-charge.
- On native, CSV/JSON export goes through the OS share sheet as text. Web downloads a real file.
- Payment details and guest linking need a connection in cloud mode (they wait for the server's answer instead of queueing offline). Confirm/reject, guests and payments queue offline like everything else.
- In the demo workspace the other people aren't real accounts, so a payment you report to them stays pending.
- Removing a friend is remembered on this device only (there is no friends table).
- Removing a group member is an online action in cloud mode (it needs the server's answer: only the creator, only at a zero balance).
