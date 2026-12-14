import '../../global.css';
import { scheduleSync } from '@/infrastructure/sync/sync'; // also registers auto-sync on edits + foreground
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useStore } from '@/store';
import { appHeader } from '@/shared/components/AppBar';
import { DesktopShell } from '@/shared/components/DesktopShell';
import { ToastHost } from '@/shared/components/Toast';
import { StorageNotice } from '@/shared/components/StorageNotice';
import { ConsentPrompt } from '@/features/auth';
import { KeyboardProvider } from '@/infrastructure/keyboard';
import { useAppFonts } from '@/infrastructure/fonts';
import { cssVars, PALETTE, themeStyle, useScheme } from '@/shared/theme';

// Nav chrome (headers, card backgrounds, transitions) in the same palette as the Tailwind tokens.
const navTheme = (s: 'light' | 'dark') => {
  const c = PALETTE[s];
  const base = s === 'dark' ? DarkTheme : DefaultTheme;
  return { ...base, colors: { ...base.colors, primary: c.ink, background: c.canvas, card: c.canvas, text: c.ink, border: c['surface-2'] } };
};

export default function RootLayout() {
  const hydrated = useStore((s) => s.hydrated);
  const hasSession = useStore((s) => !!s.session);
  const scheme = useScheme();
  const fonts = useAppFonts();

  // Web: dialogs and popovers render outside the app's root view, so the palette goes on <html> too
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const root = document.documentElement;
    Object.entries(cssVars(scheme)).forEach(([k, v]) => root.style.setProperty(k, v));
    root.style.colorScheme = scheme;
  }, [scheme]);

  useEffect(() => {
    if (!hydrated || !hasSession) return;
    scheduleSync(0); // pull other members' changes, then generate due recurring expenses
  }, [hydrated, hasSession]);

  if (!hydrated || !fonts) {
    // Local storage and the fonts load in a frame or two: a plain canvas (same colour as the splash) avoids any
    // spinner flash, and holding until the fonts are in means no text reflows after first paint.
    return <View className="flex-1 bg-canvas" />;
  }

  return (
    <View style={[{ flex: 1 }, themeStyle[scheme]]}>
    <KeyboardProvider>
    <ThemeProvider value={navTheme(scheme)}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <DesktopShell>
        {/* Every screen uses the same AppBar; forms are pushed like any page (not modals) so they get the same back button */}
        <Stack screenOptions={{ header: appHeader, contentStyle: { backgroundColor: PALETTE[scheme].canvas } }}>
          {/* Signed out, every screen but login redirects there (deep links, reloads, browser Back) */}
          {/* "/" signed out: the website on the web, sign-in in the apps. Other pages below go to sign-in */}
          <Stack.Protected guard={hasSession} redirectTo={Platform.OS === 'web' ? '/welcome' : '/login'}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={hasSession} redirectTo="/login">
            <Stack.Screen name="group/[id]" options={{ title: 'Group' }} />
            <Stack.Screen name="expense/[id]" options={{ title: 'Expense' }} />
            <Stack.Screen name="expense/add" options={{ title: 'Add expense' }} />
            <Stack.Screen name="expense/scan" options={{ title: 'Scan a receipt' }} />
            <Stack.Screen name="expense/assistant" options={{ title: 'Describe an expense' }} />
            <Stack.Screen name="settle" options={{ title: 'Settle up' }} />
            <Stack.Screen name="group/new" options={{ title: 'New group' }} />
            <Stack.Screen name="friend/[id]" options={{ title: 'Friend' }} />
            <Stack.Screen name="friend/new" options={{ title: 'Add person' }} />
            <Stack.Screen name="friend/scan" options={{ title: 'Scan a friend’s QR' }} />
            <Stack.Screen name="payments" options={{ title: 'Payments' }} />
            <Stack.Screen name="payment-qr" options={{ title: 'Payment QR' }} />
            <Stack.Screen name="search" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
            <Stack.Screen name="delete-account" options={{ title: 'Delete account' }} />
            <Stack.Screen name="activity" options={{ title: 'Activity' }} />
            <Stack.Screen name="insights" options={{ title: 'Insights' }} />
          </Stack.Protected>
          {/* The website: web, signed out only */}
          <Stack.Protected guard={!hasSession && Platform.OS === 'web'} redirectTo="/">
            <Stack.Screen name="welcome" options={{ headerShown: false, title: 'fracX: shared costs, settled fairly' }} />
          </Stack.Protected>
          <Stack.Screen name="login" options={{ headerShown: false }} />
          {/* Public: linked from Google's sign-in consent screen */}
          <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
          <Stack.Screen name="terms" options={{ title: 'Terms' }} />
          <Stack.Screen name="about" options={{ title: 'About' }} />
          <Stack.Screen name="contact" options={{ title: 'Contact' }} />
          {/* Google sign-in returns here */}
          <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
          {/* A public share link (/s/<token>): readable without an account */}
          <Stack.Screen name="s/[token]" options={{ title: 'Shared expense' }} />
          {/* A public balance link (/b/<token>): a group's or a friend's balances, readable without an account */}
          <Stack.Screen name="b/[token]" options={{ title: 'Balances' }} />
          {/* Opened from the emailed reset link, signed in or not */}
          <Stack.Screen name="reset-password" options={{ title: 'Set a new password' }} />
        </Stack>
        <ToastHost />
        <StorageNotice />
        <ConsentPrompt />
      </DesktopShell>
    </ThemeProvider>
    </KeyboardProvider>
    </View>
  );
}
