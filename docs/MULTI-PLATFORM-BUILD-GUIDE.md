# fracX: building and installing on iPhone, Android and web

This is the one place that explains how to put fracX on an **iPhone (USB, free Apple account)**, an **Android phone (APK)** and the **web (Vercel)**, all using **one production Supabase project**. [SETUP.md](../SETUP.md) covers first-time local setup; this guide starts where it ends.

Quick reference (run from the project folder, `~/Desktop/splitwise/fracX`):

| What | Command |
|---|---|
| Check `.env.production` only | `node scripts/production-env.mjs` |
| iPhone over USB (Release build) | `npm run ios:install` |
| Signed Android APK | `npm run build:apk` |
| Install that APK over USB | `npm run android:install` |
| Web build into `dist/` (local) | `npm run build:production` |
| Web build on Vercel | `npm run build:vercel` (Vercel runs this itself) |

---

## 1. Architecture

```
  iPhone app ─┐
  Android app ─┼──►  ONE hosted Supabase project (production)
  Web (Vercel) ┘      auth · Postgres + RLS · storage (receipts, payment-qr, avatars)
```

- There is **no separate API server**. Every client talks straight to Supabase with the **publishable key**. Row Level Security (RLS) policies in `supabase/migrations/` decide what each signed-in user can read or write, so the publishable key is safe to ship inside the app. A secret / `service_role` key must **never** go in the app (the build refuses one).
- The clients read only these variables (`src/config/env.ts`). Expo copies them into the JavaScript bundle **at build time**, so changing them means rebuilding:

  | Variable | Required | Meaning |
  |---|---|---|
  | `EXPO_PUBLIC_SUPABASE_URL` | yes | `https://<project-ref>.supabase.co` |
  | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | `sb_publishable_…` (older projects: the "anon public" key) |
| `EXPO_PUBLIC_WEB_URL` | phones: yes, for share links | The Vercel address, e.g. `https://fracx.vercel.app`. The Share → **Link** button opens `<this>/s/<code>`; the web app uses its own address |

- App identifiers: iOS bundle id **`com.sawmeeracharya.splitease`** (the old `com.splitease.app` belongs to another Apple team, so a free Personal Team can't sign it). Android package **`com.splitease.app`**. URL scheme **`fracx://`**.
- `ios/` and `android/` are **generated** by `expo prebuild` from `app.json` and `plugins/` and are git-ignored. Never edit them by hand; a rebuild can overwrite them. Android release signing comes from `plugins/withReleaseSigning.js`.

## 2. Environments, and how a build picks one

| Environment | Backend | Settings file | Used by |
|---|---|---|---|
| development | local Docker Supabase (`npm run db:start`, `http://127.0.0.1:54421`) | `.env` | `npx expo start`, `npm run ios` / `android`, tests |
| production | the hosted Supabase project | `.env.production` | every script in this guide, and Vercel (dashboard variables) |

There is no staging environment. Both files are git-ignored (only `.env.example` is committed).

**How Expo chooses (SDK 58)**, from the [Expo environment-variables guide](https://docs.expo.dev/guides/environment-variables/):
- Each command has a mode and sets `NODE_ENV` to it, overriding any value you set. `npx expo export` is production. `npx expo run:ios` is production for configurations without `Debug` in the name, so `--configuration Release` is production. `npx expo run:android` is production except for the `debug`/`debugOptimized` variants. A Gradle release build bundles with `expo export:embed --dev false`, which is also production (seen in `@expo/cli`'s `export/embed/index.js`).
- In production mode Expo loads `.env.production.local`, `.env.local`, `.env.production` **and then `.env`**. Files listed first win.
- A variable that is **already set in the shell always wins** over every file (`@expo/env`: "is already defined and IS NOT overwritten").

**The trap.** Because `.env` is loaded too, a production build quietly takes anything `.env.production` lacks from `.env`, which is the local Docker backend. Without `.env.production` at all, it would ship `http://127.0.0.1:54421`. This was tested: a plain `npx expo export` with a test-only flag set only in `.env` put that flag in the production bundle.

**What the scripts do instead** (`scripts/production-env.mjs`, used by every build script):
1. They read `.env.production` (or, on Vercel, the variables already in the environment).
2. They refuse the build if the URL is missing, isn't `https://`, or points at `localhost`, `127.x`, `10.x`, `172.16–31.x`, `192.168.x`, `169.254.x`, `[::1]` or `*.local`. They also refuse if the key is missing or is a secret / `service_role` key. The key is never printed.
3. They run the build with **only** the file's `EXPO_PUBLIC_*` values (any inherited from your shell are dropped) and with `EXPO_NO_DOTENV=1`, so Expo reads no `.env*` file. Xcode's and Gradle's bundling steps inherit that environment.
4. After building, `build:production` and `build:apk` check that the bundle really contains the production host.

## 3. Create the production Supabase project (once)

1. At https://supabase.com/dashboard, click **New project**. Use name `fracX`, the region closest to your users, the **Free** plan, and a generated database password. **Save that password** in your password manager.
2. Link this folder to the project and push the schema:
   ```bash
   supabase login
   supabase link --project-ref <project-ref>     # the id in the dashboard URL; asks for the DB password
   supabase db push --dry-run                    # lists the migrations it would apply
   supabase db push                              # applies supabase/migrations/* (tables, RLS, functions, storage buckets)
   ```
   `db push` only applies migrations the project hasn't run yet, so later runs are safe. **Never run `supabase db reset` against production** (see section 9).
3. Create `.env.production` in the project folder:
   ```bash
   cp .env.example .env.production
   open -e .env.production
   ```
   Set the two values from **Project Settings → API Keys**: the Project URL (`https://<project-ref>.supabase.co`) and the **Publishable** key (`sb_publishable_…`). Leave the optional lines commented out unless you set up section 3.5. Check it with `node scripts/production-env.mjs`.
4. **Authentication → URL Configuration**:
   - **Site URL:** your Vercel address once you have one (section 7), e.g. `https://fracx.vercel.app`.
   - **Redirect URLs:** `fracx://reset-password` and `fracx://auth-callback` (phones), `https://<your-vercel-domain>/reset-password` and `https://<your-vercel-domain>/auth-callback` (web). Without the `auth-callback` ones, Google sign-in on the phone ends on the website inside the sign-in sheet instead of returning to the app. Add `http://localhost:8081/reset-password` only if you test the web app locally against production.
   - Free-plan email is rate-limited to a few emails per hour. For real users, set up SMTP (e.g. Resend) under **Authentication → Emails → SMTP Settings**.

Free projects are paused after a period of inactivity. If the app suddenly can't sync, check whether the project needs **Restore** in the dashboard.

## 4. Mac tools (once)

- **Node** (the version you already use) and `npm install` in the project.
- **Xcode** from the App Store. Open it once and accept the license. In **Xcode → Settings → Accounts**, add your Apple ID; this creates your free **Personal Team**.
- **Android Studio**, with the SDK in `~/Library/Android/sdk`. `adb` is at `~/Library/Android/sdk/platform-tools/adb`; the scripts find it there, so it doesn't need to be on your PATH.
- **A JDK Gradle supports (17 or 21).** The system Java is very new (27), so `scripts/android-build.sh` uses, in order: `$JAVA_HOME`, Homebrew `openjdk@21`, `openjdk@17`, then Android Studio's bundled JBR. It prints which one it picked.
- **Supabase CLI** (`brew install supabase/tap/supabase`).

## 5. iPhone over USB (free Personal Team)

**First time on a phone:**
1. Connect the iPhone by USB, unlock it, and tap **Trust This Computer**.
2. On the iPhone, turn on **Settings → Privacy & Security → Developer Mode** and restart when asked.
3. Run:
   ```bash
   npm run ios:install            # or: npm run ios:install -- <device name or UDID> when several are connected
   ```
   The script checks `.env.production`, Xcode and the connected device (`xcrun devicectl list devices`), then runs `npx expo run:ios --device <udid> --configuration Release` with production settings. This generates `ios/` if needed, signs, builds and installs. The first build takes 10–20 minutes. When asked for the **development team**, pick your Personal Team.
   - If it says *"No code signing certificates are available"*, run `npx expo prebuild -p ios`, then `open ios/fracX.xcworkspace`. Select the **fracX** target → **Signing & Capabilities**, tick *Automatically manage signing*, and choose your Personal Team (Xcode creates the certificate). Close Xcode and run `npm run ios:install` again.
4. On the iPhone, open **Settings → General → VPN & Device Management**, tap your Apple ID under *Developer App*, then tap **Trust**. Now fracX opens.

**The 7-day routine.** Free Personal Team installs stop opening after 7 days. Your data is **not** lost when that happens:
- Every week (or when it says it's no longer available), plug the phone in and run `npm run ios:install` again. Installing over the expired app keeps its local data and login.
- **Don't delete the app** to fix an expired install. Deleting it erases anything that hasn't synced yet.
- Free-team limits from Apple: a few sideloaded apps per device and a small number of new app IDs per week. Keep the same bundle id and you won't hit them.

A paid Apple Developer account (US$99/year) removes the 7-day limit and enables TestFlight; that's a later step with `eas build -p ios`.

## 6. Android: keystore, APK, adb

**Once: create the upload keystore.** This is your app's signature. Every future APK must be signed with it, or phones refuse to update. Run this yourself. Keytool asks for a password and your name; with PKCS12, the key password is the same as the store password.
```bash
mkdir -p ~/.android-keystores
keytool -genkeypair -v -storetype PKCS12 -keystore ~/.android-keystores/splitease-upload.jks \
  -alias splitease-upload -keyalg RSA -keysize 2048 -validity 10000
```
Then add these lines to **`~/.gradle/gradle.properties`** (outside the repo; create the file if needed). Use the absolute path, since Gradle doesn't expand `~`:
```properties
SPLITEASE_UPLOAD_STORE_FILE=/Users/<you>/.android-keystores/splitease-upload.jks
SPLITEASE_UPLOAD_STORE_PASSWORD=<the password>
SPLITEASE_UPLOAD_KEY_ALIAS=splitease-upload
SPLITEASE_UPLOAD_KEY_PASSWORD=<the same password>
```
**Back up** the `.jks` file and the password (password manager plus an offline copy). Never commit them; `*.jks` is git-ignored anyway. If you lose them, every phone must uninstall fracX before installing a new build, and that erases unsynced local data.

**Build:**
```bash
npm run build:apk
```
This checks `.env.production` and the four Gradle properties; if they're missing, it stops and prints the commands above. Then it runs `expo prebuild -p android` and `./gradlew :app:assembleRelease`, forcing the JS bundle task to rerun so a changed `.env.production` is never skipped. It checks the APK contains the production host and prints the path:
`android/app/build/outputs/apk/release/app-release.apk`.

How signing is wired: `plugins/withReleaseSigning.js` (registered in `app.json`) adds a `release` signing config that reads the four properties, and uses it for release builds when `SPLITEASE_UPLOAD_STORE_FILE` is set. Otherwise Gradle falls back to the public debug key, so `npx expo run:android --variant release` still works for quick tests. `build:apk` never produces a debug-signed APK. You can check the signature with `cd android && ./gradlew :app:signingReport` (look at `Variant: release`).

**Install on a phone:**
1. On the phone: **Settings → About phone →** tap **Build number** 7 times, then **Developer options → USB debugging** on.
2. Connect by USB and tap **Allow** on the prompt.
3. Run `npm run android:install` (or `npm run android:install -- <serial>` when several are connected). It runs `adb install -r`, which **keeps the app's data**.
   - `INSTALL_FAILED_UPDATE_INCOMPATIBLE` means the phone has a copy signed with another key (an old debug or EAS build). Sync first (**Account → Sync now**), then uninstall it on the phone and install again.
4. Without a cable, send the APK to the phone (Google Drive, email or USB file transfer), open it, and allow "install unknown apps" for that app.

## 7. Web on Vercel

`app.json` has `web.output: "static"`, so `expo export -p web` pre-renders every route to its own HTML file (`welcome.html`, `group/[id].html` and so on), signed out. The landing page's text and images show before any JavaScript runs; the app then takes over in the browser. `src/app/+html.tsx` is the page around every route (title, link-preview tags). `vercel.json` serves them with clean URLs, sends the dynamic routes to their pre-rendered pages, and everything else to `/`:
```json
{ "cleanUrls": true, "rewrites": [{ "source": "/group/:id", "destination": "/group/%5Bid%5D" }, …, { "source": "/:path*", "destination": "/" }] }
```

Write the brackets encoded (`%5B`, `%5D`) and leave off `.html`: Vercel ignores a plain `[id].html` destination and falls through to `/`.
Code that runs while a page renders must not touch `window`, `localStorage` or the window size directly, because the pre-render has none of them. Read them in an effect, or behind `useHydrated()` (`src/shared/hooks/useHydrated.ts`), so the browser's first render matches the pre-rendered page. The theme pre-renders dark. Signed-in visitors see one logged "hydration" error per load (React redraws from the signed-out page); that is expected.

**Set up (once):**
1. Push the branch you deploy (normally `main`, per the branch workflow) to GitHub. At https://vercel.com, click **Add New → Project** and import the repository. The root directory is the repository root, the one with `package.json`. Framework preset: **Other**. Build command and output directory come from `vercel.json`. Node.js version: the newest LTS Vercel offers.
2. **Project → Settings → Environment Variables**, for the **Production** environment:
   - `EXPO_PUBLIC_SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_…`

   Vercel has no `.env.production` (it's git-ignored), so `build:vercel` validates these with the same rules and fails the deploy if they're missing or local. With only one database, any **Preview** deployment you give these variables also writes to production data. Leave them unset for Preview unless you mean that.
3. Deploy. Then add the Vercel domain to Supabase **Site URL** and **Redirect URLs** (`https://<domain>/reset-password`), as in section 3.4.

To test the production web build locally: `npm run build:production`, then `npx serve dist` (it serves clean URLs like Vercel).

**Slow-phone check.** Lighthouse's mobile run simulates a mid-range phone on slow 4G (4× slower CPU). With the local build served, run `npx lighthouse http://localhost:3000/welcome --only-categories=performance,accessibility` and again for `/login`. Last run, 15 Dec 2026, on a gzip-serving local copy: landing 91 performance (first paint 0.9 s, largest paint 3.4 s), sign-in 90. The single-page build that was live before scored 66 and 69 (first paint 2.6 s, largest paint 7.3 s). Run it after changes to the landing page, fonts or the start-up path.

On an iPhone, the web app can also be added from Safari via **Share → Add to Home Screen**. That copy has no 7-day limit, but no receipt OCR (native only).

## 8. How sync behaves (and its known gaps)

All three clients use the same code (`src/infrastructure/sync/sync.ts`, `src/store/index.ts`):
- Data lives on the device first: the Zustand store is persisted in AsyncStorage (`localStorage` on web), and so is the Supabase session. Edits show instantly.
- Changed rows are tracked as **dirty ids** and pushed about 1.5 s after an edit, then the server state is pulled. Sync also runs on start and whenever the app returns to the foreground. A failed sync retries every 30 s, and **Account → Sync now** forces one.
- Ids are generated on the device (UUID v4 format), so retrying a push upserts the same rows instead of duplicating them. Each expense is saved by the `save_expense` database function in one transaction.
- If the server *rejects* a change (permissions/validation), it's rolled back to the server copy and you're told. If the server is unreachable, the change stays on the device and retries.
- Logging out syncs first and warns if something couldn't be pushed.

Known gaps (follow-up #2 and #5 in `docs/architecture/migration-log.md`):
- Pending work is a persisted **set of dirty ids, not an operation outbox**.
- Six actions are **online-only and never queued**: removing a member, updating your profile, saving or deleting a payment profile, setting an avatar, and linking a guest. Do them while online.
- The UI can confirm a change a moment before AsyncStorage has written it. Killing the app in that instant can lose that one edit.
- Ids use `Math.random`, not a crypto RNG (collisions are very unlikely, but it's on the list).
- Because of this, **unsynced data lives only on that one device**. Deleting the app or clearing its storage before it syncs loses it.

## 9. Data-safety rules

1. **One production database for everything.** Never point a development build at it to "try something". Use the local Docker backend (`.env`) for that.
2. **Never run `supabase db reset --linked` or any seed script against production.** `npm run db:reset` (plain `supabase db reset`) only resets the local Docker database; never add `--linked` or `--db-url` to it. Schema changes go in a new file in `supabase/migrations/` and reach production only via `supabase db push` (run `--dry-run` first).
3. Back up before risky migrations. In the dashboard, **Database → Backups** (the free plan's backups are limited), or `supabase db dump --linked -f backup.sql` (that file holds user data, so keep it out of the repo).
4. Never put a secret / `service_role` key, the DB password, the keystore or its passwords in the repo, in an `EXPO_PUBLIC_*` variable, or in chat. Only the publishable key ships in apps.
5. To fix an install, update the app in place (`ios:install`, `android:install` with `-r`). Don't uninstall first, since uninstalling deletes unsynced data.
6. Keep the Android keystore and the iOS bundle id stable. Changing either makes phones treat it as a different app.

## 10. Verification checklist (after each release)

- [ ] `npx tsc --noEmit`, `npm run lint` and `npm test` pass.
- [ ] `node scripts/production-env.mjs` prints `✔ Production backend: <project-ref>.supabase.co`.
- [ ] `npm run build:production` passes its host check; `npx serve dist -s` loads, and refreshing on a deep link (e.g. `/reset-password`) still loads the app.
- [ ] `npm run build:apk` passes its host check, and `./gradlew :app:signingReport` shows `Config: release` with your `splitease-upload` alias.
- [ ] iPhone: `npm run ios:install` installs, and the app opens after trusting the developer.
- [ ] Android: `npm run android:install` installs over the previous build without uninstalling.
- [ ] On each platform: sign in with the **same account**, add an expense on one, and see it on the others (foreground the app or use **Account → Sync now**).
- [ ] Offline test: airplane mode, add an expense, go online, and it appears in Supabase **Table Editor → expenses**.
- [ ] Forgot password: the email arrives, and the link opens the app (`fracx://reset-password`) or the web page.
- [ ] Vercel production deploy shows the right Supabase host (browser devtools → Network requests go to `<project-ref>.supabase.co`).
