import { LegalPage, type Section } from './LegalPage';
import { OPERATOR } from './operator';

const SECTIONS: Section[] = [
  ['What fracX is', 'A shared ledger for flatmates, trips and friends. Add a bill, say who had what, and fracX works out each person’s share to the paisa and the fewest payments that settle it.'],
  ['What it isn’t', 'fracX never touches money. People pay each other with their own wallet or bank app, usually by scanning the payment QR the person owed has added. fracX just records it.'],
  ['Who makes it', `fracX is built and run by ${OPERATOR.name}, an individual developer, not a company. It is free, with no ads and no tracking cookies.`],
  ['Built with', 'Expo and React Native, Supabase for the database and sign-in, the Manrope typeface (SIL Open Font License), Ionicons (MIT) and parts of BoardUI (MIT). Every screenshot on the website is of fracX itself.'],
];

/** About fracX (/about): linked from the site footer and the legal pages. */
export default function AboutScreen() {
  return <LegalPage title="About fracX" sections={SECTIONS} />;
}
