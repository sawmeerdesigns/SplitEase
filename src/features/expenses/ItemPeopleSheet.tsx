import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '@/store';
import type { ItemRow } from '@/core/splitting/itemSplit';
import { allocate } from '@/core/splitting/splitCalculator';
import { formatMoney, parseMoney } from '@/core/money/currency';
import type { Currency } from '@/core/types';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { Avatar, Button, IconButton, Input, Segmented } from '@/shared/components/ui';
import { AddPersonByName } from '@/shared/components/AddPersonByName';
import { useRecentFriends } from '@/shared/components/RecentPicker';

/**
 * Who had one item: everyone on the expense with a tick (or portions), then anyone else to add to
 * the expense and this item: a friend found by name, or someone new.
 */
export function ItemPeopleSheet({ row, title, people, name, currency, onChange, onAddPerson, onClose }: {
  row: ItemRow; title: string; people: string[]; name: (id: string) => string; currency: Currency;
  onChange: (weights: ItemRow['weights']) => void;
  onAddPerson?: (id: string) => void;
  onClose: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const users = useStore((s) => s.users);
  const friends = useRecentFriends();
  // More than one of the item (4 masala tea): who had how many is the natural question, so start on portions
  const qty = Math.round(Number(row.qtyText) || 1);
  const [custom, setCustom] = useState(() => qty > 1 || Object.values(row.weights).some((w) => w > 1));
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const w = (id: string) => row.weights[id] ?? 0;
  const set = (id: string, v: number) => onChange({ ...row.weights, [id]: Math.max(0, Math.min(1000, v)) });
  const add = (id: string) => { onAddPerson?.(id); set(id, 1); setAdding(false); setQ(''); };
  const needle = q.trim().toLowerCase();
  const others = friends.filter((u) => !people.includes(u.id) && (!needle || u.name.toLowerCase().includes(needle))).slice(0, needle ? 20 : 5);
  const user = (id: string) => users.find((u) => u.id === id);
  // What each person's portions come to (the same largest-remainder split the expense uses)
  const price = parseMoney(row.priceText) ?? 0;
  const assigned = people.reduce((a, id) => a + w(id), 0);
  const shares = allocate(price, people.map(w));

  return (
    <Modal visible animationType={reducedMotion ? 'fade' : 'slide'} presentationStyle="pageSheet" onRequestClose={onClose}>
      <View className="flex-1 bg-canvas" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
        <View className="h-14 flex-row items-center px-2">
          <Text className="ml-2 flex-1 text-[20px] font-semibold text-ink" numberOfLines={1}>{title}</Text>
          <IconButton icon="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerClassName="px-4 pb-6" keyboardShouldPersistTaps="handled">
          <Segmented value={custom ? 'custom' : 'equal'} onChange={(v) => {
            if (v === 'equal') onChange(Object.fromEntries(Object.entries(row.weights).map(([k, x]) => [k, x > 0 ? 1 : 0])));
            setCustom(v === 'custom');
          }} options={[{ value: 'equal', label: 'Share equally' }, { value: 'custom', label: 'By portions' }]} />

          <View className="mb-1 mt-5 flex-row items-center justify-between">
            <Text className="text-xs text-muted">{custom ? 'How many each person had' : 'Who had it'}</Text>
            {custom && qty > 1 && (
              <Text className={`text-xs font-medium tabular-nums ${assigned === qty ? 'text-owed' : 'text-muted'}`}>{assigned} of {qty} portions</Text>
            )}
          </View>
          {people.map((id, i) => {
            const on = w(id) > 0;
            return (
              <Pressable key={id} onPress={custom ? undefined : () => set(id, on ? 0 : 1)} disabled={custom}
                accessibilityRole={custom ? undefined : 'checkbox'} accessibilityState={custom ? undefined : { checked: on }}
                className="min-h-14 flex-row items-center py-2">
                <Avatar user={user(id)} size={32} />
                <View className="ml-3 flex-1">
                  <Text className="text-[15px] text-ink" numberOfLines={1}>{name(id)}</Text>
                  {on && price > 0 && <Text className="text-xs tabular-nums text-muted">{formatMoney(shares[i], currency)}</Text>}
                </View>
                {custom ? (
                  <View className="flex-row items-center">
                    <IconButton icon="remove-circle" label={`Fewer portions for ${name(id)}`} onPress={() => set(id, w(id) - 1)} />
                    <Text className="w-6 text-center text-[15px] text-ink">{w(id)}</Text>
                    <IconButton icon="add-circle" label={`More portions for ${name(id)}`} onPress={() => set(id, w(id) + 1)} />
                  </View>
                ) : (
                  <Icon name={on ? 'checkmark-circle' : 'ellipse'} filled={on} size={24} color={on ? '#447acb' : '#9b9b9b'} />
                )}
              </Pressable>
            );
          })}

          {onAddPerson && (
            <>
              <Text className="mb-2 mt-6 text-xs text-muted">Add someone else to this item</Text>
              <View className="mb-2 h-12 flex-row items-center rounded-xl bg-surface pl-3.5">
                <Icon name="search" size={16} />
                <Input value={q} onChangeText={setQ} placeholder="Search friends" autoCapitalize="none" accessibilityLabel="Search friends" className="ml-2 h-full flex-1 text-[16px] text-ink" />
              </View>
              {others.map((u) => (
                <Pressable key={u.id} onPress={() => add(u.id)} accessibilityRole="button" accessibilityLabel={`Add ${u.name}`} className="min-h-14 flex-row items-center py-2 active:bg-surface">
                  <Avatar user={u} size={32} />
                  <Text className="ml-3 flex-1 text-[15px] text-ink" numberOfLines={1}>{u.name}</Text>
                  <Icon name="add-circle" size={24} color="#447acb" />
                </Pressable>
              ))}
              {adding ? (
                <View className="mt-3 rounded-2xl bg-surface p-3">
                  <AddPersonByName showNote={false} cta="Add friend" exclude={people} onPick={add} />
                </View>
              ) : (
                <Pressable onPress={() => setAdding(true)} accessibilityRole="button" className="mt-3 min-h-12 flex-row items-center rounded-xl bg-surface px-3.5 active:bg-surface-2">
                  <Icon name="person-add" size={20} color="#447acb" />
                  <Text className="ml-3 text-[15px] font-medium text-brand">Add new friend</Text>
                </Pressable>
              )}
            </>
          )}
        </ScrollView>
        <View className="px-4 pt-2"><Button title="Done" onPress={onClose} /></View>
      </View>
    </Modal>
  );
}
