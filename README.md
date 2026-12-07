# SplitEase

Offline-first expense splitting app built with Expo SDK 58, React Native, TypeScript, NativeWind, Zustand and AsyncStorage, with Supabase cloud sync. There are no ads and no daily limits.

To try it without setting anything up, tap **✨ Explore Demo Workspace** on the login screen. It loads 6 people plus 2 guests, 5 groups, multi-currency expenses (USD and EUR expenses in NPR/INR groups), all 5 split modes, multiple payers, recurring bills, comments and settlements. Demo-only data is labelled as such: a payment waiting for you to confirm, one waiting for someone else, a notification, and a sample payment QR (a placeholder picture, not a real code).

## Commands

```bash
npm install
npm test                 # unit tests: splits, debt simplifier, balances, currency, settlements, guests, payment QR (node:test)
npm run test:db          # schema + RLS + storage-policy suite in in-memory Postgres (PGlite), 128 checks;
                         # also fails if supabase/schema.sql drifts from supabase/migrations
npm run typecheck
npx expo start           # dev server (press i = iOS sim, a = Android, w = web)
```

## Builds for internal QA

### Android APK (local, no Expo account)
```bash
npx expo prebuild -p android
cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk  (signed with debug key, fine for internal sideloading)
```
Install on a device with `adb install -r android/app/build/outputs/apk/release/app-release.apk`, or copy the file to the phone.

You can also build in the cloud: `npx eas-cli@latest build -p android --profile preview` (this needs `eas login`).

### iOS in Xcode
```bash
npx expo prebuild -p ios        # also runs pod install
open ios/SplitEase.xcworkspace  # always the .xcworkspace, not .xcodeproj
```
In Xcode, pick a simulator and press ▶. To run on a physical iPhone, go to Signing & Capabilities, choose your Team, and change the bundle id if it clashes. Debug builds need Metro running (`npx expo start`). Release builds (Product → Scheme → Edit Scheme → Run → Release) bundle the JS and run standalone.

### Web app (and iOS "Add to Home Screen")
```bash
npm run build:web                # → dist/  (static SPA + PWA manifest)
npx serve dist -s                # or any static host: Netlify, Vercel, S3, Supabase Storage
```
On an iPhone, open the URL in Safari, then Share → **Add to Home Screen**. It runs full-screen with its own icon. Any static host works if it rewrites unknown paths to `/index.html`.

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
1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor (or `supabase link` + `supabase db push`). It sets up the tables, RLS, helper functions and the private `receipts` and `payment-qr` storage buckets. An existing project only needs the migrations in `supabase/migrations/` it has not run yet (`supabase db push` does this).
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

**Notifications** (`notifications`, you can only read and mark-read your own): a database trigger creates them when a payment is reported to you, or when your payment is confirmed or rejected. They show at the top of the Activity tab for now.

## Layout

```
src/
  app/          Expo Router routes (thin re-exports of screens)
  screens/      Groups, Friends, FriendDetail, Activity, Account, GroupDetail, AddExpense, ExpenseDetail, SettleUp, NewGroup, AddFriend, Login
  components/   ui.tsx (Avatar, Card, Pill, Banner…), Charts.tsx (donut, bars via react-native-svg)
  store/        Zustand + AsyncStorage persist, demo workspace
  services/     supabase client, auth + sync, paymentQr (save/share an image)
  utils/        splitCalculator, debtSimplifier, balances, currency, settlements, people (name matching), guestLink, paymentQr (+ tests)
  types/
supabase/schema.sql
```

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
