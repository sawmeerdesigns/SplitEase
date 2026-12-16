import { LegalPage, type Section } from './LegalPage';
import { OPERATOR } from './operator';

// Every statement here has to stay true of the code: check it when storage, sharing or sign-in change.
const SECTIONS: Section[] = [
  ['Who is responsible for your data', `fracX is run by ${OPERATOR.name}, an individual, at ${OPERATOR.address}. They decide what fracX collects and why (the "data fiduciary" under India's DPDP Act, the "controller" under the GDPR). Questions, requests and complaints go to ${OPERATOR.email}.`],
  ['What fracX collects', [
    'Your account: your name and email address, and a password, which our sign-in provider stores only in scrambled (hashed) form. If you sign in with Google, Google sends your name, email address, account ID and the address of your Google profile picture; fracX doesn’t show or copy that picture.',
    'What you add: groups, expenses, the items on a bill and who had them, payments between you, comments, and any receipt photos, group photos, profile picture and payment QR codes you upload. A payment QR comes with the provider and account name you type for it.',
    'People you add: when you add a guest, fracX stores the name and optional note you give them. Only add people who are happy to be in your ledger.',
    'Your agreement: the date you agreed to these terms and this policy, and which version.',
    'Technical records: our hosting providers keep standard server logs, such as IP addresses and times of requests, to run and protect the service.',
    'fracX does not collect your location, contacts, phone number, date of birth or any government ID, and does not ask for bank or card details. It never handles your money.',
  ]],
  ['Why', 'Only to run the ledger you asked for: show each person what they owe, sync it across your devices, let you share a link, and keep the service secure. fracX has no advertising, sells nothing about you, and does no profiling. We rely on your consent (given when you create an account) and on providing the service you signed up for.'],
  ['Cookies and storage on your device', 'fracX sets no cookies and has no ads or advertising trackers. The app keeps your sign-in and a copy of your ledger in your browser’s or phone’s storage, so it opens quickly and works offline. That storage is needed for the service to work; clearing it signs you out.'],
  ['Who else handles it', [
    'Supabase runs our database, file storage and sign-in, on servers in Mumbai, India. Vercel serves the website and, through Vercel Speed Insights, measures how fast its pages load: which page, how long it took, and the browser, device type and country. That uses no cookies and nothing that identifies you or follows you between visits or sites. Google handles sign-in only if you choose Continue with Google.',
    'Receipt scanning reads the photo on your own device; the photo is never sent anywhere to be read. On the web, the reading engine comes from fracX’s own website.',
    'Voice input uses only your device’s own speech recognition. If your device can’t do that offline, voice input stays off.',
    'Your data may be stored and processed outside your country (in India). These providers act on our instructions and may not use it for anything else.',
  ]],
  ['Who can see what', [
    'People in a group see that group’s expenses, balances, receipt photos and group photo. A friend you split with sees what you share with them. Your profile picture and payment QR are visible to people you share a group or an expense with.',
    'A balance link you create can be opened by anyone who has it, without an account: it shows names, what each person had and owes, and the payment QR of whoever is owed. Receipt photos on the link can be opened by anyone with it for 2 hours after you share it; after that, only people in that group, signed in. Turning sharing off stops the link at once.',
    'All photos are stored privately. They are shown through links that stop working after one hour at most.',
  ]],
  ['How long it is kept', [
    'While your account is open. Deleting an expense hides it for everyone in the app; it stays in our database, marked deleted, so that group balances remain correct for the others in it.',
    'To delete your account, open Settings, then Delete account. Your sign-in, profile, profile picture, payment QR, notifications and share links are removed at once. Expenses, payments, receipt photos and comments you share with others stay for them under “Deleted user”, so their balances stay right; if nothing is shared, everything goes.',
    `Can’t sign in? Email ${OPERATOR.email} from the address you signed up with and we’ll delete it within 30 days.`,
  ]],
  ['Your rights', [
    'Wherever you live, you can ask to see the data fracX holds about you, correct it, delete it, get a copy of it, or withdraw your consent (by deleting your account). You can also complain about how it’s handled, and under India’s DPDP Act name someone to act for you if you die or can’t act yourself.',
    `Write to ${OPERATOR.email}. We reply within 30 days. If you aren’t satisfied, you can complain to the data protection authority where you live: for example India’s Data Protection Board, or your national authority in the EU or UK.`,
  ]],
  ['Children', 'fracX is for people aged 18 and over. We don’t knowingly hold data about anyone younger; if you think we do, write to us and we’ll delete it.'],
  ['Security', 'Data travels encrypted. Database rules on the server decide who may read each row and each photo, whatever the app shows. No system is perfectly secure: if a breach affects you, we’ll tell you and the authorities as the law requires.'],
  ['Changes', 'If this policy changes, the new version is posted here with its date. Before a change to what personal data we collect about you or how we use it takes effect, we email the address on your account. Changes that involve no personal data, such as anonymous page-speed measurement, are only posted here.'],
];

/** Public privacy policy (/privacy): linked from sign-up, Google's consent screen and the site footer. */
export default function PrivacyScreen() {
  return <LegalPage title="Privacy policy" intro="What fracX keeps about you, why, who can see it, and how to have it changed or removed." sections={SECTIONS} />;
}
