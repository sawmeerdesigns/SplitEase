import type { ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { Button, IconButton } from './ui';
import { Logo } from './Logo';
import { Icon } from './icons';
import { haptics } from '@/infrastructure/haptics';
import { useStore } from '@/store';
import { visibleNotifications } from '@/core/notifications/notifications';
import { useDesktop } from '../hooks/useDesktop';

/**
 * The one top app bar for every screen: back (when there's somewhere to go), title, search; the bell on Home only.
 * `children` replaces the title, e.g. the search field on the search screen.
 */
export function AppBar({ title, onBack: onBackProp, search: searchProp = true, bell: bellProp = false, actions, children, sidebarPage }: { title?: string; onBack?: () => void; search?: boolean; bell?: boolean; actions?: ReactNode; children?: ReactNode; sidebarPage?: boolean }) {
  const insets = useSafeAreaInsets();
  // Desktop web has both in the sidebar (Notifications row, ⌘K search).
  const desktop = useDesktop();
  const search = searchProp && !desktop;
  const bell = bellProp && !desktop;
  // Desktop: pages in the sidebar are destinations, not steps, so no back arrow (like Groups and Friends).
  const onBack = desktop && sidebarPage ? undefined : onBackProp;
  return (
    <View style={{ paddingTop: insets.top }} className="bg-canvas">
      {/* Desktop: the title starts 16px in, on the search bar's left edge and the page content's */}
      <View className={`h-14 flex-row items-center ${desktop ? (onBack ? 'pl-1.5 pr-4' : 'px-4') : 'px-2'}`}>
        {onBack && !children ? (
          // Back and the title are one target: tapping "‹ Activity" anywhere goes back, not only the arrow
          <View className={`flex-1 flex-row ${search ? '' : 'mr-2'}`}>
            <Pressable onPress={() => { haptics.select(); onBack(); }} accessibilityRole="button" accessibilityLabel={title ? `Back, ${title}` : 'Back'}
              hitSlop={4} className="h-12 max-w-full flex-row items-center rounded-full pr-3 active:bg-surface">
              <View className="h-12 w-12 items-center justify-center"><Icon name="chevron-back" size={24} color="#faf9f7" /></View>
              <Text numberOfLines={1} className="ml-1 flex-shrink text-[20px] font-semibold tracking-tight text-ink">{title}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {onBack ? <IconButton icon="chevron-back" label="Back" onPress={onBack} /> : !desktop && <View className="w-2" />}
            <View className={`flex-1 ${onBack ? 'ml-1' : desktop ? '' : 'ml-2'} ${search ? '' : 'mr-2'}`}>
              {children ?? <Text numberOfLines={1} className="text-[20px] font-semibold tracking-tight text-ink">{title}</Text>}
            </View>
          </>
        )}
        {actions}
        {bell && <Bell />}
        {search && <IconButton icon="search" label="Search" onPress={() => router.push('/search')} />}
      </View>
    </View>
  );
}

/** Shared links (no account needed): the brand, and a way into fracX. Same column as the page below it. */
function PublicBar() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top }} className="bg-canvas">
      <View className="mx-auto h-14 w-full max-w-[720px] flex-row items-center justify-between px-4">
        <View className="flex-row items-center gap-2" accessibilityRole="header">
          <Logo size={28} />
          <Text className="text-[18px] font-semibold tracking-tight text-ink">fracX</Text>
        </View>
        <Button small title="Visit fracX" onPress={() => router.replace('/')} />
      </View>
    </View>
  );
}

/** The title row's add action: a small filled button, the one call to action on its screen. */
function HeaderAction({ title, href }: { title: string; href: '/group/new' | '/friend/new' }) {
  return <View className="ml-2"><Button small icon="add" title={title} onPress={() => router.push(href)} /></View>;
}

/** Notifications, with the unread count as a badge. */
function Bell() {
  const unread = useStore((s) => visibleNotifications(s.notifications, s.notificationPrefs).filter((n) => !n.readAt).length);
  return (
    <View>
      <IconButton icon="notifications" label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onPress={() => router.push('/notifications')} />
      {unread > 0 && (
        <View pointerEvents="none" className="absolute right-0.5 top-0.5 h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1">
          <Text className="text-[12px] font-semibold text-canvas">{unread > 9 ? '9+' : unread}</Text>
        </View>
      )}
    </View>
  );
}

// Screens where search would throw away a half-filled form, plus search itself.
const NO_SEARCH = new Set(['expense/add', 'settle', 'group/new', 'friend/new', 'search', 'reset-password']);
const TAB_ROOTS = new Set(['index', 'groups', 'friends', 'account']);
const SIDEBAR_PAGES = new Set(['activity', 'insights', 'payments', 'notifications']);
// Public share links: opened by people without an account, so no search and no "back" into the app
const PUBLIC_LINKS = new Set(['s/[token]', 'b/[token]']);

interface HeaderProps { navigation: { goBack(): void }; route: { name: string }; options: { title?: string }; back?: unknown }

/** `header` for both the Stack and the Tabs navigators, so every screen gets the same bar. */
export function appHeader({ navigation, route, options, back }: HeaderProps) {
  // A detail page opened directly (web reload, deep link) has no history: back goes home instead.
  const onBack = back ? () => navigation.goBack() : TAB_ROOTS.has(route.name) || PUBLIC_LINKS.has(route.name) ? undefined : () => router.replace('/');
  // Friends: scan a friend's profile QR to add them (phone only; the camera isn't used on the web).
  // Groups and Friends: the screen's add action sits on the title row, so it reads as an action, not another card.
  const actions = route.name === 'groups' ? <HeaderAction title="Add group" href="/group/new" />
    : route.name === 'friends' ? (
      <>
        {Platform.OS !== 'web' && <IconButton icon="qr-code" label="Scan a friend’s QR code" onPress={() => router.push('/friend/scan')} />}
        <HeaderAction title="Add friend" href="/friend/new" />
      </>
    ) : undefined;
  // Public links: the brand instead of a page title (the page's own heading says what it is), and a way in
  if (PUBLIC_LINKS.has(route.name)) return <PublicBar />;
  return <AppBar title={options.title ?? ''} onBack={onBack} search={!NO_SEARCH.has(route.name) && !PUBLIC_LINKS.has(route.name)} bell={route.name === 'index'} actions={actions} sidebarPage={SIDEBAR_PAGES.has(route.name)} />;
}
