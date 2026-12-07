import { Pressable, View } from 'react-native';
import { Redirect, Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../../store';
import { visibleNotifications } from '../../utils/notifications';
import { appHeader } from '../../components/AppBar';
import { useDesktop } from '../../utils/useDesktop';

type IconName = keyof typeof Ionicons.glyphMap;
function TabIcon({ name, color, focused }: { name: IconName; color: unknown; focused: boolean }) {
  return <Ionicons name={(focused ? name : `${name}-outline`) as IconName} size={24} color={color as string} />;
}

export default function TabsLayout() {
  const hasSession = useStore((s) => !!s.session);
  const desktop = useDesktop(); // desktop web navigates from the sidebar instead
  const unread = useStore((s) => visibleNotifications(s.notifications, s.notificationPrefs).filter((n) => !n.readAt).length);
  if (!hasSession) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#ffffff',
        tabBarInactiveTintColor: '#999999',
        header: appHeader,
        tabBarStyle: desktop ? { display: 'none' } : { height: 84, paddingTop: 6, borderTopColor: '#1a1a1a' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Groups', tabBarIcon: (p) => <TabIcon name="people" {...p} /> }} />
      <Tabs.Screen name="friends" options={{ title: 'Friends', tabBarIcon: (p) => <TabIcon name="person" {...p} /> }} />
      <Tabs.Screen
        name="add"
        options={{
          title: 'Add expense',
          tabBarLabel: () => null,
          tabBarButton: () => (
            <View className="flex-1 items-center">
              <Pressable
                onPress={() => router.push('/expense/add')}
                accessibilityRole="button"
                accessibilityLabel="Add expense"
                className="-mt-5 h-16 w-16 items-center justify-center rounded-full border-4 border-canvas bg-ink active:opacity-80"
              >
                <Ionicons name="add" size={30} color="#090909" />
              </Pressable>
            </View>
          ),
        }}
      />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarBadge: unread || undefined, tabBarIcon: (p) => <TabIcon name="time" {...p} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: (p) => <TabIcon name="person-circle" {...p} /> }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights', tabBarIcon: (p) => <TabIcon name="pie-chart" {...p} /> }} />
    </Tabs>
  );
}
