# Legal and privacy risk review (14 December 2026)

Not legal advice: a developer's checklist of where fracX stands against the laws its users are likely under.
Get a lawyer in the operator's country to read the terms and policy before a public launch.

fracX is run by an individual (no company). Data sits in Supabase, Mumbai (ap-south-1); the website is on Vercel.
Users are mostly in Nepal and India, but the website is open to anyone.

## Must fix before launch

| Risk | Why it matters | What to do |
| --- | --- | --- |
| Operator details are blanks | DPDP, GDPR and Nepal's Privacy Act all need a named person and a contact; the footer and legal pages show `[…]` placeholders | Fill in `src/features/legal/operator.ts` (name, address, email, country) |
| No in-app account deletion | Apple App Store guideline 5.1.1(v) requires it for apps with sign-up; Google Play requires a deletion link. Today it is "email us" | Add Settings > Delete account (an edge function that deletes the auth user, profile, uploads, and anonymises shared expenses) |
| Deletion within 30 days is a manual promise | The policy commits to it; nothing automates it | Keep a log of requests, or build the button above |
| Policy changes are promised by email | The policy and terms say users are emailed before a material change | Send that email when it happens; consider re-asking consent in the app (CONSENT_VERSION in `auth.repo.ts`) |

## Data protection

| Law | Position | Gaps |
| --- | --- | --- |
| India, DPDP Act 2023 (and 2025 Rules) | Consent checkbox on sign-up, recorded with version and time in the user's metadata; notice in plain language; rights and grievance contact listed | Consent is not recorded for accounts made before 14 Dec 2026. Grievance reply time: Rules expect a published period (30 days stated). Children: the Act requires verifiable parental consent under 18, so fracX is 18+ (self-declared only) |
| Nepal, Individual Privacy Act 2075 (2018) | Consent, purpose, access and correction covered | Storing Nepali users' data in India is a cross-border transfer; the policy discloses it, but the Act's rules on transfer are thin, so get local advice |
| EU / UK GDPR | Lawful basis (consent and contract), rights, processors and transfers disclosed | No EU/UK representative (Art. 27) if EU users are targeted; prices are in NPR and the site isn't marketed in the EU, which lowers the risk. No formal Data Processing Agreement signed with Supabase/Vercel: accept their standard DPAs in their dashboards |
| California CCPA/CPRA | Applies only above revenue/volume thresholds fracX doesn't meet | None now; the policy already says no data is sold or shared for ads |

## Third parties and embeds (checked in code)

- No analytics, no ad SDKs, no tracking pixels, no third-party cookies. Fonts are bundled (Manrope), not loaded from Google Fonts.
- tesseract.js (web receipt scanning) downloads its worker and language data from `cdn.jsdelivr.net`: the user's IP reaches jsDelivr. Disclosed. Self-hosting those files in `public/` would remove it.
- Google sign-in: only when chosen. Google's profile picture URL lands in Supabase auth metadata; fracX doesn't use it.
- The `parse-expense` LLM assistant is off in production (no `LLM_BASE_URL` secret, no `EXPO_PUBLIC_LLM_ASSIST`). If it's ever turned on, typed sentences go to that LLM provider: update the privacy policy first.
- The assistant's session log (`ai_expense_sessions`) was removed (migration `20261220000000`): it stored typed sentences that nothing read.

## Sharing

- Balance links are public by design: names, amounts and the sharer's payment QR (account name visible) are readable by anyone with the link. Receipt photos are readable by anyone with it for 2 hours after each share, then only by group members signed in. Stopping the link removes everything.
- Guests are added by name without their own consent. The terms ask users to add people only with their agreement; that's the most that can be done.

## Storage

- Every bucket is private. Photos are served by `createSignedUrl` links of at most one hour (`PHOTO_LINK_SECONDS`); receipt links on public pages never outlive the 2-hour window.
- RLS decides who can sign: owner and people they share a group with (avatars, QR), group members (group photos), anyone who can see the expense (receipts), the link (shared receipts). Tests: `supabase/tests/rls.test.mjs`.

## Content and claims

- Website claims checked against the code: "no ads", "no daily limits", "friends don't need an account", offline sync, currencies (fixed: NPR default plus INR, USD, EUR, GBP), who can see expenses (now mentions receipts on links).
- Images: all screenshots and the film are of fracX itself. Fonts: Manrope (OFL). Icons: Ionicons (MIT). BoardUI components (MIT, credited in source). The film's narration is a HeyGen text-to-speech voice (made through HyperFrames on the user's HeyGen sign-in): check HeyGen's terms allow commercial use of generated audio on your plan, and keep that note with the film's source.
- Alt text: every `<img>`/`Image` now has a description or is marked decorative; the film has a text alternative (the narration).

## Terms

- Governing law: the operator's country, without removing consumer protections where the user lives (needed for EU/India consumers).
- Liability limits are "as far as the law allows"; outright exclusions don't hold for consumers in the EU, UK or India.
- fracX is not a payment service: it never holds money, which keeps it outside Nepal Rastra Bank / RBI payment rules. Don't add in-app payments without revisiting this.
