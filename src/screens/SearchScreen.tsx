import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useMe, useStore } from '@/store';
import { CATEGORIES } from '@/core/categories/categories';
import { formatMoney } from '@/core/money/currency';
import { AppBar } from '@/shared/components/AppBar';
import { Text } from '@/shared/components/Text';
import { CategoryTile, GroupTile, Icon } from '@/shared/components/icons';
import { Avatar, Card, DateStamp, Empty, SectionTitle } from '@/shared/components/ui';

/** Groups, friends and expenses matching `q`. Shared with the desktop ⌘K palette (src/desktop/CommandPalette). */
export function useSearch(q: string) {
  const me = useMe();
  const { groups, users, expenses } = useStore();
  const term = q.trim().toLowerCase();
  const has = (...xs: (string | undefined)[]) => xs.some((x) => x?.toLowerCase().includes(term));
  const groupName = (id: string | null) => (id ? groups.find((g) => g.id === id)?.name ?? 'Group' : 'Non-group');

  const gs = term ? groups.filter((g) => has(g.name)) : [];
  const fs = term ? users.filter((u) => u.id !== me && has(u.name, u.email)) : [];
  const es = term
    ? expenses.filter((e) => !e.deletedAt && has(e.description, e.notes, CATEGORIES[e.category].label, groupName(e.groupId))).slice(0, 30)
    : [];
  return { term, gs, fs, es, groupName };
}

/** One search across groups, friends and expenses (description, notes, category, group name). */
export default function SearchScreen() {
  const [q, setQ] = useState('');
  const { term, gs, fs, es, groupName } = useSearch(q);
  const none = term && !gs.length && !fs.length && !es.length;

  return (
    <View className="flex-1 bg-canvas">
      <AppBar onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} search={false}>
        <View className="h-10 flex-row items-center rounded-full bg-surface px-3.5">
          <Icon name="search" size={16} />
          <TextInput
            value={q}
            onChangeText={setQ}
            autoFocus
            placeholder="Search"
            placeholderTextColor="#999999"
            returnKeyType="search"
            accessibilityLabel="Search groups, friends and expenses"
            className="ml-2 h-full flex-1 text-base text-ink"
          />
          {!!q && (
            <Pressable onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}>
              <Icon name="close-circle" filled size={18} color="#666666" />
            </Pressable>
          )}
        </View>
      </AppBar>

      <ScrollView contentContainerClassName="px-4 pb-16" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {!term && <Empty icon="search" title="Find any group, friend or expense" body="Results show as you type. Expenses match on description, notes, category or group" />}
        {none && <Empty icon="search" title={`Nothing matches “${q.trim()}”`} body="Try a name, a description or a category like Travel" action={{ label: 'Clear search', onPress: () => setQ('') }} />}

        {gs.length > 0 && <SectionTitle>Groups</SectionTitle>}
        <View className="gap-2">
          {gs.map((g) => (
            <Card key={g.id} className="flex-row items-center p-3" onPress={() => router.push(`/group/${g.id}`)}>
              <GroupTile group={g} size={40} />
              <Text className="ml-3 flex-1 text-[15px] font-medium text-ink" numberOfLines={1}>{g.name}</Text>
              <Text className="text-xs text-muted">{g.memberIds.length} members</Text>
            </Card>
          ))}
        </View>

        {fs.length > 0 && <SectionTitle>Friends</SectionTitle>}
        <View className="gap-2">
          {fs.map((u) => (
            <Card key={u.id} className="flex-row items-center p-3" onPress={() => router.push(`/friend/${u.id}`)}>
              <Avatar user={u} size={40} />
              <View className="ml-3 flex-1">
                <Text className="text-[15px] font-medium text-ink" numberOfLines={1}>{u.name}</Text>
                <Text className="mt-0.5 text-xs text-muted" numberOfLines={1}>{u.email}</Text>
              </View>
            </Card>
          ))}
        </View>

        {es.length > 0 && <SectionTitle>Expenses</SectionTitle>}
        <View className="gap-2">
          {es.map((e) => (
            <Card key={e.id} className="flex-row items-center p-3" onPress={() => router.push(`/expense/${e.id}`)}>
              <DateStamp d={new Date(e.date)} />
              <CategoryTile category={e.category} />
              <View className="ml-3 flex-1">
                <Text className="text-[15px] font-medium text-ink" numberOfLines={1}>{e.description}</Text>
                <Text className="mt-0.5 text-xs text-muted" numberOfLines={1}>{groupName(e.groupId)}</Text>
              </View>
              <Text className="ml-2 text-sm font-medium text-ink">{formatMoney(e.amount, e.currency)}</Text>
            </Card>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
