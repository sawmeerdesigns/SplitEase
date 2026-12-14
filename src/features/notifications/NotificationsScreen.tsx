import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useMotion } from '@/shared/components/motion';
import { router } from 'expo-router';
import { useStore, useFirstLoad } from '@/store';
import { notificationHref, visibleNotifications } from '@/core/notifications/notifications';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { FirstLoad, RowsSkeleton } from '@/shared/components/Skeleton';
import { Button, Card, Empty, relDate, rowed } from '@/shared/components/ui';

export const ICON: Record<string, string> = {
  expense_created: 'add-circle', expense_updated: 'create', expense_deleted: 'trash', member_added: 'person-add', member_removed: 'person-remove',
  settlement_reported: 'cash', settlement_confirmed: 'checkmark-circle', settlement_rejected: 'close-circle',
};

/** Everything sent to you: unread first in bold, tap to open what it is about (and mark it read). */
export default function NotificationsScreen() {
  const motion = useMotion();
  const loading = useFirstLoad();
  const { notifications, notificationPrefs, expenses, groups, markNotificationsRead } = useStore();
  const items = visibleNotifications(notifications, notificationPrefs);
  const unread = items.filter((n) => !n.readAt);
  const muted = Object.values(notificationPrefs).some((v) => !v);

  if (loading) return <FirstLoad state={loading} skeleton={<RowsSkeleton rows={5} />} what="Your notifications" />;

  return (
    <Animated.FlatList
      itemLayoutAnimation={motion.layout}
      className="flex-1 bg-canvas"
      contentContainerClassName="p-4 pb-16"
      data={items}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={
        items.length ? (
          <View className="mb-3 min-h-9 flex-row items-center justify-between">
            <Text className="text-[14px] text-muted">{unread.length ? `${unread.length} unread` : 'All caught up'}</Text>
            {unread.length > 0 && <Button small variant="ghost" title="Mark all read" onPress={() => markNotificationsRead(unread.map((n) => n.id))} />}
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <Empty
          icon="notifications"
          title="You’re all caught up"
          body={`New expenses, group changes and payments to confirm will land here${muted ? '. Some kinds are turned off in Account' : ''}`}
          action={muted ? { label: 'Notification settings', onPress: () => router.push('/(tabs)/account') } : undefined}
        />
      }
      ItemSeparatorComponent={() => <View className="h-2" />}
      renderItem={rowed(({ item: n }) => {
        const href = notificationHref(n, { expense: (id) => expenses.some((e) => e.id === id), group: (id) => groups.some((g) => g.id === id) });
        const open = () => {
          markNotificationsRead([n.id]);
          if (href) router.push(href as never);
        };
        return (
          <Card onPress={open} className={`flex-row items-start p-3 ${n.readAt ? 'opacity-70' : ''}`}>
            <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-2"><Icon name={ICON[n.type] ?? 'notifications'} size={16} color="#faf9f7" /></View>
            <View className="ml-3 flex-1">
              <View className="flex-row items-center">
                <Text className={`flex-1 text-sm text-ink ${n.readAt ? '' : 'font-semibold'}`}>{n.title}</Text>
                {!n.readAt && <View className="ml-2 h-2 w-2 rounded-full bg-brand" accessibilityLabel="Unread" />}
              </View>
              {!!n.message && <Text className="mt-0.5 text-[14px] leading-[18px] text-muted">{n.message}</Text>}
              <Text className="mt-1 text-[13px] text-muted">{relDate(n.at)}{n.demo ? ', demo' : ''}</Text>
            </View>
          </Card>
        );
      })}
    />
  );
}
