# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

One Expo codebase: iPhone and Android apps plus a web app at fracx.vercel.app (desktop layout on wide screens).

## Users

(Inferred from the app and demo data; not yet confirmed by the owner.) People in Nepal sharing costs: flatmates (rent, groceries, utilities), friends on trips and treks, and lunch or dinner crews. Some people in a group have no account; they are added as guests.

## Product Purpose

Keep a running ledger of shared costs so everyone knows who owes whom, down to the paisa, and settle up with the least number of payments.

## Positioning

(Inferred.) Built for how bills are actually split in Nepal: rupees first, itemised restaurant bills with VAT and service charge split by who had what (including portions of a shared plate), receipts scanned on the phone, payment QRs (eSewa, Khalti, bank) shown to whoever owes, and live balance links anyone can open without an account.

## Operating Context

Splitting happens at the table or right after a trip: someone paid, takes a photo of the bill, assigns items, and shares a link in the group chat (Messenger, WhatsApp, Viber). People settle by scanning the payee's QR in their payment app.

## Capabilities and Constraints

- Groups and one-on-one (non-group) expenses; guests without accounts, linkable later.
- Six split modes: equal, exact, percentage, shares, adjustment, by item (portions per item; tax, service charge and discount shared in proportion).
- Receipt scan (on-device text recognition), multiple payers, recurring bills, comments.
- Debt simplification; settle up with confirmation by the recipient; payment QR per person.
- Balance share links (/b/…) and expense share links (/s/…), public and read-only, live-updating, revocable.
- Insights, activity, notifications; CSV and JSON backup export; JSON backup import into another account.
- Offline-first with cloud sync (Supabase). Demo workspace with sample data, no account needed.
- Currency: NPR today (display currency fixed to NPR).
- Mobile apps are internal builds (not in the App Store or Play Store yet).

## Brand Commitments

- Name: fracX (product renamed from SplitEase; some internal identifiers keep the old name on purpose).
- Logo: a coin cut by a fraction slash, off-white half and brand-blue (#447acb) half, on a dark tile (assets/brand/).
- Voice: plain, short, specific sentences; no hype. Login line: "Shared costs, settled fairly".

## Evidence on Hand

- Real app UI (web build runs locally and at fracx.vercel.app) and the demo workspace's synthetic data.
- No testimonials, user counts, press or pricing exist. The README states "no ads and no daily limits". Do not invent customers, numbers or store availability.
- Demo video: to be made from the app; none exists yet.

## Product Principles

1. Exact to the paisa: every rupee is accounted for, shown, and explainable.
2. Fair by what you had, not just equal shares.
3. Nobody needs an account to see what they owe.
4. Settling is one scan away.
5. Works offline; nothing is lost.
