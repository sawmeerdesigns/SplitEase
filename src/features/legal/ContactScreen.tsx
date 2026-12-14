import { LegalPage, type Section } from './LegalPage';
import { OPERATOR } from './operator';

// No form on purpose: an email needs no extra data stored by fracX, and the reply goes where you wrote from.
const SECTIONS: Section[] = [
  ['Email', `${OPERATOR.email}. Questions, bugs, ideas, and requests about your data (a copy or a correction; you can delete your account yourself in Settings) all go here. We answer within 30 days, usually much sooner.`],
  ['Grievances', `For a complaint about how your personal data is handled, write to the same address with “Grievance” in the subject. ${OPERATOR.name} handles these personally.`],
  ['Post', OPERATOR.address],
  ['Security issues', 'Found a way to see data you shouldn’t? Please email first and give us a chance to fix it before telling anyone else.'],
];

/** Contact (/contact): how to reach the person who runs fracX. */
export default function ContactScreen() {
  return <LegalPage title="Contact" intro="fracX is run by one person. The quickest way to reach them is email." sections={SECTIONS} />;
}
