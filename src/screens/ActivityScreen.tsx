import { useState } from 'react';
import { FlatList, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useMe, useStore, useFirstLoad } from '@/store';
import { formatMoney } from '@/core/money/currency';
import { CATEGORIES } from '@/core/categories/categories';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { FirstLoad, RowsSkeleton } from '@/shared/components/Skeleton';
import { Avatar, Card, Empty, Pill, relDate } from '@/shared/components/ui';
import { activityHref, visibleNotifications } from '@/core/notifications/notifications';
import { canRespond } from '@/core/settlements/settlements';
import type { Activity, ActivityType, Category, User } from '@/core/types';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { ActivityTable } from '@/shared/components/DesktopViews';

export const ICON: Record<ActivityType, string> = {
  expense_created: 'add-circle', expense_updated: 'create', expense_deleted: 'trash', comment_added: 'chatbubble',
  settlement: 'cash', group_created: 'people', group_updated: 'settings', reminder: 'notifications', member_added: 'person-add', member_removed: 'person-remove',
};
export const DATES = [{ label: 'Any time', days: 0 }, { label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }];

/** "@{id} paid @{id2}" -> "You paid Priya" / "Priya paid you", from the viewer's perspective. */
export const renderActivity = (text: string, me: string, users: User[]) =>
  text.replace(/@\{([^}]+)\}/g, (_, id: string, i: number) =>
    id === me ? (i === 0 ? 'You' : 'you') : users.find((u) => u.id === id)?.name.split(' ')[0] ?? 'Someone');

const cutoff = (days: number) => (days ? new Date(Date.now() - days * 86400000).toISOString() : '');

export default function ActivityScreen() {
  const { activity, groups, users } = useStore();
  const me = useMe();
  const loading = useFirstLoad();
  const desktop = useDesktop();
  const [q, setQ] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [days, setDays] = useState(0);
  const [since, setSince] = useState('');
  const pickDays = (d: number) => {
    setDays(d);
    setSince(cutoff(d));
  };
  const filtered = !!(q || groupId || category || days);
  const clear = () => {
    setQ('');
    setGroupId(null);
    setCategory(null);
    pickDays(0);
  };
  const items = activity.filter(
    (a) =>
      (!q || renderActivity(a.text, me, users).toLowerCase().includes(q.toLowerCase())) &&
      (!groupId || a.groupId === groupId) &&
      (!category || a.category === category) &&
      a.at >= since,
  );

  if (loading) return <FirstLoad state={loading} skeleton={<RowsSkeleton rows={6} />} what="Your activity" />;
  if (desktop) return <ActivityTable items={items} total={activity.length} f={{ q, setQ, groupId, setGroupId, category, setCategory, days, pickDays, filtered, clear }} />;

  return (
    <FlatList
      className="flex-1 bg-canvas"
      contentContainerClassName="pb-32"
      data={items}
      keyExtractor={(a) => a.id}
      ListHeaderComponent={
        <>
        <Inbox />
        {activity.length ? (
          <View className="px-4 pt-4">
            <View className="mb-3 h-12 flex-row items-center rounded-xl border border-line bg-surface px-3.5">
              <Icon name="search" size={16} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Filter activity"
                placeholderTextColor="#999999"
                className="ml-2 h-full flex-1 text-base text-ink"
                accessibilityLabel="Filter activity"
              />
            </View>
            {/* Filters: one row each, tight together, then a larger gap before the list */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-1">
              <Pill label="All groups" active={!groupId} onPress={() => setGroupId(null)} />
              {groups.map((g) => <Pill key={g.id} label={g.name} active={groupId === g.id} onPress={() => setGroupId(g.id)} />)}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-1">
              <Pill label="All categories" active={!category} onPress={() => setCategory(null)} />
              {(Object.keys(CATEGORIES) as Category[]).map((c) => (
                <Pill key={c} icon={CATEGORIES[c].icon} label={CATEGORIES[c].label} active={category === c} onPress={() => setCategory(c)} />
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-5">
              {DATES.map((d) => <Pill key={d.label} label={d.label} active={days === d.days} onPress={() => pickDays(d.days)} />)}
            </ScrollView>
          </View>
        ) : null}
        </>
      }
      ListEmptyComponent={
        filtered ? (
          <Empty icon="search" title="No activity matches these filters" body="Entries that match your search, group, category and dates will show here" action={{ label: 'Clear filters', onPress: clear }} />
        ) : (
          <Empty icon="time" title="Everything that happens will show here" body="Every expense, edit, comment and payment by you and your friends, with nothing hidden" action={{ label: 'Add an expense', onPress: () => router.push('/expense/add') }} />
        )
      }
      ItemSeparatorComponent={() => <View className="h-2" />}
      renderItem={({ item: a }) => <View className="px-4"><ActivityRow a={a} /></View>}
    />
  );
}

/** One feed entry; a tap opens what it is about (see activityHref). Also used for Recent activity on Home. */
export function ActivityRow({ a }: { a: Activity }) {
  const { users, expenses, groups } = useStore();
  const me = useMe();
  const e = a.expenseId && a.type !== 'expense_deleted' ? expenses.find((x) => x.id === a.expenseId && !x.deletedAt) : undefined;
  const net = e ? (e.payers.find((p) => p.userId === me)?.amount ?? 0) - (e.splits.find((x) => x.userId === me)?.amount ?? 0) : 0;
  const badge = a.category && a.type.startsWith('expense') ? CATEGORIES[a.category].icon : ICON[a.type];
  const href = activityHref(a, me, { expense: (id) => expenses.some((x) => x.id === id && !x.deletedAt), group: (id) => groups.some((g) => g.id === id) });
  return (
    <Card onPress={href ? () => router.push(href as never) : undefined} className="flex-row items-start p-3">
      <View>
        <Avatar user={users.find((u) => u.id === a.userId)} size={40} />
        <View className="absolute -bottom-1 -right-1 h-5 w-5 items-center justify-center rounded-full border-2 border-surface bg-surface-2">
          <Icon name={badge} size={11} color="#ffffff" />
        </View>
      </View>
      <View className="ml-3 flex-1">
        <Text className={`text-sm leading-5 text-ink ${a.type === 'expense_deleted' ? 'line-through' : ''}`}>{renderActivity(a.text, me, users)}</Text>
        {e && a.type !== 'comment_added' && (
          <Text className={`mt-0.5 text-sm font-medium ${net > 0 ? 'text-owed' : net < 0 ? 'text-owe' : 'text-muted'}`}>
            {net > 0 ? `You get back ${formatMoney(net, e.currency)}` : net < 0 ? `You owe ${formatMoney(-net, e.currency)}` : 'You don’t owe anything'}
          </Text>
        )}
        <Text className="mt-1 text-xs text-muted">{relDate(a.at)} · {new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
      </View>
      {href && <View className="ml-2 self-center"><Icon name="chevron-forward" size={16} /></View>}
    </Card>
  );
}

/** Payments to confirm + notifications (full list on their own screen). */
function Inbox() {
  const me = useMe();
  const { notifications, notificationPrefs, settlements } = useStore();
  const unread = visibleNotifications(notifications, notificationPrefs).filter((n) => !n.readAt).length;
  const toConfirm = settlements.filter((s) => canRespond(me, s)).length;
  const row = (icon: string, title: string, sub: string, hot: boolean, href: '/payments' | '/notifications') => (
    <Card onPress={() => router.push(href)} className="mb-2 flex-row items-center p-3">
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-surface-2"><Icon name={icon} color="#ffffff" /></View>
      <View className="ml-3 flex-1">
        <Text className="text-[15px] font-medium text-ink">{title}</Text>
        <Text className={`mt-0.5 text-xs ${hot ? 'text-brand' : 'text-muted'}`}>{sub}</Text>
      </View>
      <Icon name="chevron-forward" size={16} />
    </Card>
  );
  return (
    <View className="px-4 pt-4">
      {row('notifications', 'Notifications', unread ? `${unread} unread` : 'Nothing new', unread > 0, '/notifications')}
      {row('cash', 'Payments', toConfirm ? `${toConfirm} waiting for you to confirm` : 'Pending and past payments', toConfirm > 0, '/payments')}
      <View className="h-2" />
    </View>
  );
}
