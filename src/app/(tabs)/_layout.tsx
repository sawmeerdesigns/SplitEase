import { Redirect, Tabs } from 'expo-router';
import { useStore } from '@/store';
import { appHeader } from '@/shared/components/AppBar';
import { TabBar } from '@/shared/components/TabBar';
import { useDesktop } from '@/shared/hooks/useDesktop';

export default function TabsLayout() {
  const hasSession = useStore((s) => !!s.session);
  const desktop = useDesktop(); // desktop web navigates from the sidebar instead
  if (!hasSession) return <Redirect href="/login" />;

  return (
    // firstRoute: Android Back on any other tab goes to Home; Back on Home leaves the app.
    <Tabs backBehavior="firstRoute" screenOptions={{ header: appHeader }} tabBar={(p) => (desktop ? null : <TabBar {...p} />)}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="groups" options={{ title: 'Groups' }} />
      <Tabs.Screen name="friends" options={{ title: 'Friends' }} />
      {/* desktop opens it from the sidebar's Settings, with Profile as one of its sections */}
      <Tabs.Screen name="account" options={{ title: desktop ? 'Settings' : 'Profile' }} />
    </Tabs>
  );
}
