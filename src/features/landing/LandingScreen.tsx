import { Redirect } from 'expo-router';

/** The website is web-only (LandingScreen.web.tsx); the phone apps open on sign-in. */
export default function LandingScreen() {
  return <Redirect href="/login" />;
}
