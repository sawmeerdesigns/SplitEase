import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe, useStore } from '@/store';
import { labelFor } from '@/core/people/people';
import type { Group, User } from '@/core/types';
import { AddPersonByName } from './AddPersonByName';
import { Text } from './Text';
import { GroupTile, Icon } from './icons';
import { Avatar, Empty, IconButton, Input, Row } from './ui';

/** Friends, most recently split with first (people never in an expense keep their list order, after). */
export function useRecentFriends(): User[] {
  const me = useMe();
  const { users, expenses } = useStore();
  const last = new Map<string, string>();
  for (const e of expenses) for (const s of [...e.splits, ...e.payers]) if ((last.get(s.userId) ?? '') < e.date) last.set(s.userId, e.date);
  return users.filter((u) => u.id !== me).sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? ''));
}

/** Groups, most recently used first. */
export function useRecentGroups(): Group[] {
  const { groups, expenses } = useStore();
  const last = new Map<string, string>();
  for (const e of expenses) if (e.groupId && (last.get(e.groupId) ?? '') < e.date) last.set(e.groupId, e.date);
  return [...groups].sort((a, b) => (last.get(b.id) ?? b.createdAt).localeCompare(last.get(a.id) ?? a.createdAt));
}

/**
 * People without a group: the chosen ones as removable chips (they wrap, no sideways scrolling) and an
 * "Add people" button opening the searchable list (with "Add new friend" at the top).
 */
export function FriendPicker({ selected, onToggle }: { selected: string[]; onToggle: (id: string) => void }) {
  const me = useMe();
  const users = useStore((s) => s.users);
  const recent = useRecentFriends();
  const [open, setOpen] = useState(false);
  const chosen = selected.map((id) => users.find((u) => u.id === id)).filter((u): u is User => !!u);
  return (
    <View className="flex-row flex-wrap items-center gap-y-2">
      {chosen.map((u) => (
        <Row key={u.id}><Pressable onPress={() => onToggle(u.id)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Remove ${labelFor(u, users, me)}`}
          className="mr-2 h-9 flex-row items-center rounded-lg bg-brand-soft pl-1 pr-2.5 active:opacity-80">
          <Avatar user={u} size={26} />
          <Text className="ml-1.5 text-sm font-medium text-ink">{labelFor(u, users, me)}</Text>
          <View className="ml-1"><Icon name="close" size={14} /></View>
        </Pressable></Row>
      ))}
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" className="h-11 flex-row items-center rounded-xl bg-surface px-3.5 active:bg-surface-2">
        <Icon name="person-add" size={20} color="#447acb" />
        <Text className="ml-2 text-[15px] font-medium text-brand">{chosen.length ? 'Add more' : 'Add people'}</Text>
      </Pressable>
      <SearchSheet open={open} onClose={() => setOpen(false)} title="Add people" placeholder="Search friends"
        items={recent.map((u) => ({ id: u.id, label: labelFor(u, users, me), sub: u.email, lead: <Avatar user={u} size={32} /> }))}
        selected={selected} onPick={onToggle} addFriend={(id) => { if (!selected.includes(id)) onToggle(id); }} />
    </View>
  );
}

/** The 2 most recent groups as cards and a search box, in one row (no sideways scrolling). Tap the chosen group again to clear it. */
export function GroupPicker({ selected, onPick }: { selected: string | null; onPick: (id: string | null) => void }) {
  const recent = useRecentGroups();
  const [open, setOpen] = useState(false);
  const shown = [...recent.filter((g) => g.id === selected), ...recent.filter((g) => g.id !== selected)].slice(0, 2);
  const toggle = (id: string) => onPick(selected === id ? null : id);
  return (
    <View className="flex-row gap-2">
      {shown.map((g) => {
        const on = g.id === selected;
        return (
          <Pressable key={g.id} onPress={() => toggle(g.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={g.name}
            className={`h-14 flex-1 flex-row items-center rounded-xl px-2.5 ${on ? 'bg-brand-soft' : 'bg-surface active:bg-surface-2'}`}>
            <GroupTile group={g} size={32} />
            <Text className={`ml-2 flex-1 text-[14px] font-medium leading-4 ${on ? 'text-ink' : 'text-muted'}`} numberOfLines={2}>{g.name}</Text>
            {on && <Icon name="checkmark-circle" filled size={20} color="#447acb" />}
          </Pressable>
        );
      })}
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Search groups"
        className="h-14 w-14 items-center justify-center rounded-xl bg-surface active:bg-surface-2">
        <Icon name="search" size={24} color="#faf9f7" />
      </Pressable>
      <SearchSheet open={open} onClose={() => setOpen(false)} title="Groups" placeholder="Search groups"
        items={recent.map((g) => ({ id: g.id, label: g.name, sub: `${g.memberIds.length} people`, lead: <GroupTile group={g} size={32} /> }))}
        selected={selected ? [selected] : []} onPick={(id) => { toggle(id); setOpen(false); }} />
    </View>
  );
}

function SearchSheet({ open, onClose, title, placeholder, items, selected, onPick, addFriend }: {
  open: boolean; onClose: () => void; title: string; placeholder: string;
  items: { id: string; label: string; sub?: string; lead: ReactNode }[];
  selected: string[]; onPick: (id: string) => void; addFriend?: (id: string) => void;
}) {
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const needle = q.trim().toLowerCase();
  const hits = needle ? items.filter((i) => i.label.toLowerCase().includes(needle) || i.sub?.toLowerCase().includes(needle)) : items;
  return (
    <Modal visible={open} animationType={reducedMotion ? 'fade' : 'slide'} presentationStyle="pageSheet" onRequestClose={onClose}>
      <View className="flex-1 bg-canvas" style={{ paddingBottom: insets.bottom }}>
        <View className="h-14 flex-row items-center px-2">
          <Text className="ml-2 flex-1 text-[20px] font-semibold text-ink">{title}</Text>
          <IconButton icon="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerClassName="px-4 pb-8" keyboardShouldPersistTaps="handled">
          <View className="mb-3 h-12 flex-row items-center rounded-xl bg-surface pl-3.5">
            <Icon name="search" size={16} />
            <Input value={q} onChangeText={setQ} autoFocus placeholder={placeholder} returnKeyType="search" autoCapitalize="none" accessibilityLabel={placeholder} className="ml-2 h-full flex-1 text-[16px] text-ink" />
          </View>
          {addFriend && (adding ? (
            <View className="mb-3 rounded-xl bg-surface p-3">
              <AddPersonByName showNote={false} cta="Add friend" exclude={selected} onPick={(id) => { addFriend(id); setAdding(false); }} />
            </View>
          ) : (
            <Pressable onPress={() => setAdding(true)} accessibilityRole="button" className="mb-3 min-h-12 flex-row items-center rounded-xl bg-surface px-3.5 active:bg-surface-2">
              <Icon name="person-add" size={20} color="#447acb" />
              <Text className="ml-3 text-[15px] font-medium text-brand">Add new friend</Text>
            </Pressable>
          ))}
          {hits.map((i) => {
            const on = selected.includes(i.id);
            return (
              <Pressable key={i.id} onPress={() => onPick(i.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} className="-mx-2 min-h-14 flex-row items-center rounded-lg px-2 py-2 active:bg-surface">
                {i.lead}
                <View className="ml-3 flex-1">
                  <Text className="text-[15px] text-ink" numberOfLines={1}>{i.label}</Text>
                  {!!i.sub && <Text className="text-[13px] text-muted" numberOfLines={1}>{i.sub}</Text>}
                </View>
                {on && <Icon name="checkmark-circle" filled size={24} color="#447acb" />}
              </Pressable>
            );
          })}
          {!!needle && !hits.length && (
            <Empty inline icon="search" title={`Can’t find “${q.trim()}”`}
              body={addFriend ? 'Check the spelling, or add them as a new friend' : 'Check the spelling, or try part of the group’s name'}
              action={addFriend ? { label: 'Add new friend', onPress: () => setAdding(true) } : undefined} />
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
