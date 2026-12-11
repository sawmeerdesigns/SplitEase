import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe, useStore } from '@/store';
import { labelFor } from '@/core/people/people';
import type { Group, User } from '@/core/types';
import { AddPersonByName } from './AddPersonByName';
import { Text } from './Text';
import { GroupTile, groupIcon, Icon } from './icons';
import { Avatar, IconButton, Input, Pill } from './ui';

const RECENT = 4;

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
 * The 4 most recent people as chips, plus a search button that opens the full, searchable list
 * (with "Add new friend" at the top). Selected people always stay visible as chips.
 */
export function FriendPicker({ selected, onToggle }: { selected: string[]; onToggle: (id: string) => void }) {
  const me = useMe();
  const users = useStore((s) => s.users);
  const recent = useRecentFriends();
  const [open, setOpen] = useState(false);
  const shown = [...recent.filter((u) => selected.includes(u.id)), ...recent.filter((u) => !selected.includes(u.id)).slice(0, RECENT)];
  return (
    <View className="flex-row items-center">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-1">
        {shown.map((u) => <Pill key={u.id} label={labelFor(u, users, me)} active={selected.includes(u.id)} onPress={() => onToggle(u.id)} />)}
      </ScrollView>
      <IconButton icon="search" label="Search friends" onPress={() => setOpen(true)} />
      <SearchSheet open={open} onClose={() => setOpen(false)} title="Friends" placeholder="Search friends"
        items={recent.map((u) => ({ id: u.id, label: labelFor(u, users, me), sub: u.email, lead: <Avatar user={u} size={32} /> }))}
        selected={selected} onPick={onToggle} addFriend={(id) => { if (!selected.includes(id)) onToggle(id); }} />
    </View>
  );
}

/** The 4 most recent groups as chips plus search. Tapping the selected group again clears it. */
export function GroupPicker({ selected, onPick }: { selected: string | null; onPick: (id: string | null) => void }) {
  const recent = useRecentGroups();
  const [open, setOpen] = useState(false);
  const shown = [...recent.filter((g) => g.id === selected), ...recent.filter((g) => g.id !== selected).slice(0, RECENT)];
  const toggle = (id: string) => onPick(selected === id ? null : id);
  return (
    <View className="flex-row items-center">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-1">
        {shown.map((g) => <Pill key={g.id} icon={groupIcon(g.emoji)} label={g.name} active={selected === g.id} onPress={() => toggle(g.id)} />)}
      </ScrollView>
      <IconButton icon="search" label="Search groups" onPress={() => setOpen(true)} />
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
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const needle = q.trim().toLowerCase();
  const hits = needle ? items.filter((i) => i.label.toLowerCase().includes(needle) || i.sub?.toLowerCase().includes(needle)) : items;
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View className="flex-1 bg-canvas" style={{ paddingBottom: insets.bottom }}>
        <View className="h-14 flex-row items-center px-2">
          <Text className="ml-2 flex-1 text-[20px] font-semibold text-ink">{title}</Text>
          <IconButton icon="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerClassName="px-4 pb-8" keyboardShouldPersistTaps="handled">
          <View className="mb-3 h-12 flex-row items-center rounded-xl border border-line bg-surface pl-3.5">
            <Icon name="search" size={16} />
            <Input value={q} onChangeText={setQ} autoFocus placeholder={placeholder} autoCapitalize="none" accessibilityLabel={placeholder} className="ml-2 h-full flex-1 text-[16px] text-ink" />
          </View>
          {addFriend && (adding ? (
            <View className="mb-3 rounded-2xl border border-line bg-surface p-3">
              <AddPersonByName showNote={false} cta="Add friend" exclude={selected} onPick={(id) => { addFriend(id); setAdding(false); }} />
            </View>
          ) : (
            <Pressable onPress={() => setAdding(true)} accessibilityRole="button" className="mb-3 min-h-12 flex-row items-center rounded-xl bg-surface px-3.5 active:bg-surface-2">
              <Icon name="person-add" size={20} color="#0099ff" />
              <Text className="ml-3 text-[15px] font-medium text-brand">Add new friend</Text>
            </Pressable>
          ))}
          {hits.map((i) => {
            const on = selected.includes(i.id);
            return (
              <Pressable key={i.id} onPress={() => onPick(i.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} className="min-h-14 flex-row items-center border-b border-line py-2 active:bg-surface">
                {i.lead}
                <View className="ml-3 flex-1">
                  <Text className="text-[15px] text-ink" numberOfLines={1}>{i.label}</Text>
                  {!!i.sub && <Text className="text-xs text-muted" numberOfLines={1}>{i.sub}</Text>}
                </View>
                {on && <Icon name="checkmark-circle" filled size={24} color="#0099ff" />}
              </Pressable>
            );
          })}
          {!hits.length && <Text className="py-8 text-center text-sm text-muted">Nothing matches “{q.trim()}”</Text>}
        </ScrollView>
      </View>
    </Modal>
  );
}
