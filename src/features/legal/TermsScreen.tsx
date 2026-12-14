import { LegalPage, type Section } from './LegalPage';
import { OPERATOR } from './operator';

const SECTIONS: Section[] = [
  ['The service', `fracX ("the app") helps groups of people keep track of shared costs and who owes whom. It is run by ${OPERATOR.name}, an individual ("we"). By creating an account you agree to these terms and to the privacy policy.`],
  ['Who can use it', 'You must be 18 or older and able to agree to these terms. One account per person; keep your password to yourself.'],
  ['fracX keeps a ledger, not your money', [
    'fracX records amounts and shows who owes whom. It does not hold, send or receive money, and it is not a bank, wallet or payment service. Payments happen directly between people, in their own payment apps, outside fracX.',
    'Balances are only as accurate as what people enter. Check amounts before you pay. A receipt read by the app is a draft for you to check, not a guarantee. fracX gives no financial, tax or legal advice.',
    'We aren’t responsible for payments between users, disputes about them, or debts someone doesn’t pay.',
  ]],
  ['What you add', [
    'You keep ownership of what you add. You let us store it and show it to the people you share it with, only to run the service.',
    'Only add what you have the right to share. Add other people (guests) only with their agreement, and don’t upload photos of anyone’s private documents beyond the bill itself.',
    'A balance link shows that group’s or friend’s balances to anyone who has it, and its receipt photos for 2 hours after you share it. Share links only with people who should see them, and turn sharing off when you’re done.',
  ]],
  ['Fair use', 'Don’t use fracX to break the law, harass people, record debts that aren’t real, attempt to get at other people’s data, overload or probe the service, or copy it. We may suspend an account that does, and tell you why unless the law prevents it.'],
  ['Price and changes', 'fracX is free today. If we ever charge for it, we’ll tell you in advance and nothing already in your ledger will be locked away. We may change or stop features; if we stop the service, we’ll give you notice and a way to download your data.'],
  ['Availability', 'We work to keep fracX running and your data safe, but it is provided as it is, without a promise that it will always be available or free of errors. Keep your own export (Settings, Export) of anything you can’t afford to lose.'],
  ['Liability', 'As far as the law allows, we are not liable for indirect losses, or for losses from relying on balances that were entered wrongly. Nothing in these terms limits rights you have as a consumer that the law of your country doesn’t let anyone take away.'],
  ['Closing your account', 'You can stop using fracX at any time and ask us to close your account (see the privacy policy). We may close accounts that break these terms.'],
  ['Law and disputes', `These terms are governed by the law of ${OPERATOR.country}, and disputes go to its courts. If you live elsewhere, you keep the protections of your own country’s law that can’t be waived, and you can bring a claim where you live if that law allows it. Please write to ${OPERATOR.email} first: most problems are quicker to fix by talking.`],
  ['Changes to these terms', 'We post new versions here with their date, and email you before a change that matters to how you use fracX takes effect. If you don’t agree, you can close your account.'],
];

/** Terms and conditions (/terms): linked from sign-up and the site footer. */
export default function TermsScreen() {
  return <LegalPage title="Terms and conditions" intro="The agreement between you and the person who runs fracX, in plain language." sections={SECTIONS} />;
}
