import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useStore, useMe } from '@/store';
import { Text } from '@/shared/components/Text';
import { GROUP_ICONS, Icon } from '@/shared/components/icons';
import { Banner, Button, Field, Pill, SectionTitle } from '@/shared/components/ui';
import { AddPersonByName } from '@/shared/components/AddPersonByName';
import { labelFor } from '@/core/people/people';
import type { Currency } from '@/core/types';


export default function NewGroupScreen() {
  const me = useMe();
  const { users, addGroup } = useStore();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('people');
  const currency: Currency = 'NPR'; // NPR only for now
  const [members, setMembers] = useState<string[]>([]);
  const [error, setError] = useState('');

  const create = () => {
    if (!name.trim()) return setError('Give the group a name');
    if (!members.length) return setError('Add at least one member');
    const g = addGroup({ name: name.trim(), emoji: icon, currency, memberIds: [me, ...members] });
    router.replace(`/group/${g.id}`);
  };

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-16" keyboardShouldPersistTaps="handled">
      <Field label="Group name" value={name} onChangeText={setName} placeholder="e.g. Kathmandu Flatmates" maxLength={80} autoFocus />
      <SectionTitle>Icon</SectionTitle>
      <View className="flex-row flex-wrap gap-2">
        {GROUP_ICONS.map((i) => (
          <Pressable
            key={i}
            onPress={() => setIcon(i)}
            accessibilityRole="radio"
            accessibilityLabel={i}
            accessibilityState={{ selected: icon === i }}
            className={`h-12 w-12 items-center justify-center rounded-xl border ${icon === i ? 'border-brand bg-surface-2' : 'border-line bg-surface'}`}
          >
            <Icon name={i} size={20} color={icon === i ? '#d4d4d4' : '#9b9b9b'} />
          </Pressable>
        ))}
      </View>
      <SectionTitle right={<Button small variant="ghost" icon="person-add" title="New friend" onPress={() => router.push('/friend/new')} />}>Members</SectionTitle>
      <View className="flex-row flex-wrap gap-y-2">
        <Pill label="You" active onPress={() => {}} />
        {users.filter((u) => u.id !== me).map((u) => {
          const on = members.includes(u.id);
          return <Pill key={u.id} label={labelFor(u, users, me)} active={on} onPress={() => setMembers(on ? members.filter((m) => m !== u.id) : [...members, u.id])} />;
        })}
      </View>
      <SectionTitle>Add someone by name</SectionTitle>
      <AddPersonByName cta="Add to group" exclude={members} onPick={(id) => setMembers((m) => (m.includes(id) ? m : [...m, id]))} />
      {!!error && <Banner ok={false} text={error} />}
      <View className="mt-6"><Button title="Create group" onPress={create} /></View>
      <Text className="mt-3 text-center text-xs text-muted">Simplify debts is on by default, and you can change it any time</Text>
    </ScrollView>
  );
}
