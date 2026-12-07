# SplitEase

Offline-first expense splitting app built with Expo SDK 58, React Native, TypeScript, NativeWind, Zustand and AsyncStorage, with Supabase cloud sync. There are no ads and no daily limits.

To try it without setting anything up, tap **✨ Explore Demo Workspace** on the login screen. It loads 6 people, 4 groups, multi-currency expenses (USD and EUR expenses in NPR/INR groups), all 5 split modes, multiple payers, recurring bills, comments and settlements.

## Commands

```bash
npm install
npm test                 # unit tests: split calculator, debt simplifier, balances, currency (node:test)
npm run test:db          # schema + RLS security suite in in-memory Postgres (PGlite), 43 checks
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
1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor (or `supabase link` + `supabase db push`). It sets up the tables, RLS, helper functions and the private `receipts` storage bucket.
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

In cloud mode a friend must already have a SplitEase account before you can add them, because expense rows reference their profile.

## Layout

```
src/
  app/          Expo Router routes (thin re-exports of screens)
  screens/      Groups, Friends, FriendDetail, Activity, Account, GroupDetail, AddExpense, ExpenseDetail, SettleUp, NewGroup, AddFriend, Login
  components/   ui.tsx (Avatar, Card, Pill, Banner…), Charts.tsx (donut, bars via react-native-svg)
  store/        Zustand + AsyncStorage persist, demo workspace
  services/     supabase client, auth + sync
  utils/        splitCalculator, debtSimplifier (+ tests), balances, currency, categories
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
