import { ScrollView, View } from 'react-native';
import { Text } from '@/shared/components/Text';

const SECTIONS: [string, string][] = [
  ['What SplitEase stores', 'Your name, email address and, if you add them, a profile picture and payment QR codes. The groups, expenses, receipts, group photos, comments and payments you and the people you share with enter. If you sign in with Google, we receive only your name, email address and Google account ID.'],
  ['Where it is kept', 'In our database and file storage hosted by Supabase. Receipts, profile pictures and group photos are private: only people in the same group or ledger can open them. Nothing is sold, and nothing is shared with advertisers.'],
  ['What stays on your device', 'Voice input and receipt scanning run on your device. No audio is recorded or sent anywhere, and receipt images are only uploaded if you attach them to an expense.'],
  ['Who can see what', 'People in a group see that group’s expenses and balances. A friend you split with sees what you share with them. If you create a share link, anyone with that link sees a summary of that one expense (names and amounts, no emails, notes or receipts) until you turn the link off.'],
  ['Deleting your data', 'You can delete your own expenses, groups and comments in the app. To delete your account and everything only you can see, contact us through the support email shown on SplitEase’s Google sign-in screen, and we will remove it within 30 days. Shared expenses other members still need may keep your name.'],
  ['Changes', 'If this policy changes, the new version is posted on this page with its date.'],
];

/** Public privacy policy (/privacy): linked from Google's sign-in consent screen. */
export default function PrivacyScreen() {
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-2xl px-5 py-6">
      <Text className="text-[28px] font-semibold tracking-tight text-ink">Privacy policy</Text>
      <Text className="mt-1 text-sm text-muted">SplitEase · updated 12 December 2026</Text>
      {SECTIONS.map(([title, body]) => (
        <View key={title} className="mt-6">
          <Text className="text-[17px] font-semibold text-ink">{title}</Text>
          <Text className="mt-2 text-[15px] leading-6 text-muted">{body}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
