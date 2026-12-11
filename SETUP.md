# SplitEase: setup guide (no tech experience needed)

Go one part at a time and don't skip ahead. If something goes wrong, copy the error message and ask for help.

---

## Before you start: 3 basics

**1. What "Terminal" is.** It's a window where you type commands to your Mac.
- To open it, press **⌘ + Space**, type **Terminal**, and press **Enter**.
- Every grey box below is a command. Copy one line, paste it into Terminal with **⌘ + V**, and press **Enter**.
- Wait until the command finishes before pasting the next one. It's finished when you can type again.

**2. Go to your project folder.** Do this every time you open a new Terminal window:
```
cd ~/Desktop/splitwise/SplitEase
```

**3. Stopping and canceling.** To stop a program that keeps running (like the app server), press **Control + C**.

Tools this guide uses: Node, Supabase CLI, Xcode (for iPhone) and the Android SDK.

---

## PART 1: See the app on your computer (about 5 minutes)

1. Open Terminal and go to the project folder (Basic 2).
2. Install the app's building blocks:
   ```
   npm install
   ```
   This can take a few minutes. Some yellow "warn" lines are normal.
3. Start the app:
   ```
   npx expo start --web
   ```
4. Open Chrome and go to **http://localhost:8081**.
5. **To try the desktop layout:** make the window big (full screen). You'll see the sidebar on the left. Press **⌘ + K** to search.
6. **To try the phone layout:** make the window narrow.
7. When you're done, press **Control + C** in Terminal.

Without Part 2, the app saves data only on your computer (demo mode).

---

## PART 2: Put your database online with Supabase (about 20 minutes)

Supabase is the free online service that stores users, groups and expenses.

### Step 2.1: Create a Supabase account and project
1. Go to **https://supabase.com** and click **Start your project**. Sign up; using GitHub is easiest.
2. Click **New project** and fill it in:
   - **Name:** `SplitEase`
   - **Database password:** click **Generate a password**, then **save it somewhere safe**.
   - **Region:** choose the one closest to you, for example *Mumbai* or *Singapore*.
   - **Plan:** Free.
3. Click **Create new project** and wait about 2 minutes.

### Step 2.2: Connect your project folder to it
1. The browser address looks like `supabase.com/dashboard/project/abcdefghijk`. The last part (`abcdefghijk`) is your **project ID**. Copy it.
2. Log in:
   ```
   supabase login
   ```
   A browser window opens. Click **Authorize**.
3. Link the folder to your project. Replace `YOUR-PROJECT-ID` with your project ID:
   ```
   supabase link --project-ref YOUR-PROJECT-ID
   ```
   When it asks for the database password, paste the one you saved. The password won't show as you type; that's normal.
4. Check what would be created, then create all the tables and security rules in the online database (this Supabase CLI needs `--remote` to target the online project; without it, it talks to the local Docker database):
   ```
   supabase db push --remote --dry-run
   supabase db push --remote
   ```
   Type **Y** and press Enter when it asks. Never run `supabase db reset` against the online project: it deletes everyone's data.

### Step 2.3: Point the app at the online database
1. In Supabase, click **Project Settings** (the gear icon), then **API** (or **API Keys**).
2. Copy the **Project URL** and the **Publishable key** (starts with `sb_publishable_`; if you only see an "anon public" key, use that).
3. Open the **production** settings file (the one the phone apps and website are built from):
   ```
   cp -n .env.example .env.production; open -e .env.production
   ```
4. Change the two lines so they look like this, using your own values:
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://abcdefghijk.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxx
   ```
5. Press **⌘ + S** to save, then close the window.

6. Check it: `node scripts/production-env.mjs` should print "✔ Production backend: …".

`.env.production` is private and never uploaded to GitHub. Keep **`.env`** for development: it points at the local Docker database (`npm run db:start`). Production builds only ever read `.env.production`; see section 3 of [docs/MULTI-PLATFORM-BUILD-GUIDE.md](docs/MULTI-PLATFORM-BUILD-GUIDE.md).

### Step 2.4: Make "Forgot password" emails work
1. In Supabase, go to **Authentication**, then **URL Configuration**.
2. Under **Redirect URLs**, add these one at a time:
   ```
   splitease://reset-password
   http://localhost:8081/reset-password
   ```
   If you put the website online, also add `https://your-site-address/reset-password`.
3. **Email sending:** Supabase's free built-in email only sends a few emails per hour. That's fine for testing. For real users:
   - Create a free account at **https://resend.com**.
   - In Supabase, go to **Authentication** → **Emails** → **SMTP Settings** and enter the details Resend gives you.

### Step 2.5: Check it works
1. Start the app again with `npx expo start --web`.
2. Sign up with your email in the app.
3. In Supabase, open **Authentication** → **Users**. Your account should be listed.

---

## PART 3: Smarter AI assistant (optional, free, about 10 minutes)

The assistant already works without this. This step only makes it better at understanding unusual sentences.

1. Go to **https://console.groq.com**, sign up for free, open **API Keys**, and click **Create API Key**. Copy the key (starts with `gsk_`).
2. Run this. Replace `gsk_YOURKEY` with your key and keep everything else the same:
   ```
   supabase secrets set LLM_BASE_URL=https://api.groq.com/openai/v1 LLM_API_KEY=gsk_YOURKEY LLM_MODEL=llama-3.1-8b-instant
   ```
3. Upload the assistant's server code:
   ```
   supabase functions deploy parse-expense
   ```
4. Turn it on in the app:
   - Run `open -e .env`.
   - Find `# EXPO_PUBLIC_LLM_ASSIST=1` and delete the `# ` at the start.
   - Save with ⌘ + S.
5. Restart the app (Control + C, then `npx expo start --web`).

Never paste this key into a chat, email or the code. It only goes in the `supabase secrets` command.

---

## PART 4: Make the Android app (APK) (about 30 minutes, mostly waiting)

> **Building the real (production) apps and website?** Use **[docs/MULTI-PLATFORM-BUILD-GUIDE.md](docs/MULTI-PLATFORM-BUILD-GUIDE.md)**. It covers the iPhone over USB, a signed APK on your Mac and the website on Vercel, all sharing one online database. The EAS steps below are the cloud alternative.

The easiest way is **EAS**, Expo's free cloud service that builds the app for you.

1. Create a free account at **https://expo.dev/signup**.
2. Install the EAS tool:
   ```
   npm install -g eas-cli
   ```
3. Log in:
   ```
   eas login
   ```
4. Connect the project:
   ```
   eas init
   ```
   Answer **Y** to the questions.
5. Give EAS your online database settings. The `.env` file isn't uploaded, so the app needs them another way:
   ```
   eas env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://abcdefghijk.supabase.co --environment preview --visibility plaintext
   ```
   ```
   eas env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_xxxxxxxx --environment preview --visibility plaintext
   ```
   Use your own values from Step 2.3. If you did Part 3, also run the same command with `EXPO_PUBLIC_LLM_ASSIST` and the value `1`.
6. Start the build:
   ```
   eas build --platform android --profile preview
   ```
   - If it asks to create a "keystore", say **Y**. That's the app's signature, and Expo stores it safely.
   - The build takes 10–20 minutes. When it's finished you get a **link and a QR code**.
7. **Install it on an Android phone:**
   - Scan the QR code with the phone (or open the link) and download the APK.
   - Tap the file. If Android warns about "unknown apps", allow it for your browser, then tap **Install**.

---

## PART 5: Make the iPhone app (about 30 minutes)

### Option A: Free, on the iPhone simulator on your Mac
1. Open **Xcode** once from Applications so it can finish setting up. Accept its terms if asked.
2. Run:
   ```
   npx expo run:ios
   ```
   The first time takes 10–15 minutes. A virtual iPhone opens with SplitEase on it.

### Option B: On your real iPhone
1. **Free way (the app stops working after 7 days, then you reinstall):** follow section 5 of **[docs/MULTI-PLATFORM-BUILD-GUIDE.md](docs/MULTI-PLATFORM-BUILD-GUIDE.md)**. In short: plug the iPhone in, run `npm run ios:install`, then on the iPhone trust your developer profile under **Settings** → **General** → **VPN & Device Management**.
2. **Proper way:**
   - Join the Apple Developer Program at **https://developer.apple.com/programs** (US$99 per year).
   - Run `eas build --platform ios`. Later, `eas submit` sends it to the App Store or TestFlight.

**Important:** receipt scanning only works in these real builds (Parts 4 and 5). It doesn't work in the "Expo Go" app or the website.

---

## PART 6: Test everything on a real phone (about 30 minutes)

- [ ] Sign up and log in
- [ ] Create a group and add 2–3 friends (try one as a "guest")
- [ ] Add an expense split **equally**
- [ ] Add one split by **exact amounts**, one by **percentages**, one by **shares**, and one **by items**
- [ ] **Scan a receipt** with the camera, check the items, and confirm
- [ ] Use the **Assistant**: type "I paid 1200 for dinner with Sita" and confirm
- [ ] **Settle up** with someone, and confirm that you received the payment
- [ ] Add your **payment QR** in Account, then view it
- [ ] **Share** a group summary as text and as an image
- [ ] Turn on **Airplane mode**, add an expense, turn it off, and check that it syncs (Supabase → **Table Editor** → **expenses**)
- [ ] Use **Forgot password** and check that the email arrives and the link works

For anything that breaks, take a screenshot and note what you did.

---

## PART 7: Clean up (optional, 1 minute)

Stop the practice database that runs on your Mac (this doesn't touch your online Supabase):
```
supabase stop
```

---

## Saving changes to GitHub

The code is at **github.com/sawmeerdesigns/SplitEase** (branch `main`). After changing things:
```
git add -A
git commit -m "describe what changed"
git push
```
`.env` (your private keys) is never uploaded. Only `.env.example` is.
