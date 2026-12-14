import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useStore, useMe } from '@/store';
import { Text } from '@/shared/components/Text';
import { GROUP_ICONS, GroupTile, Icon } from '@/shared/components/icons';
import { Banner, Button, Disclosure, Field, Pill, SectionTitle } from '@/shared/components/ui';
import { haptics } from '@/infrastructure/haptics';
import { AddPersonByName } from '@/shared/components/AddPersonByName';
import { labelFor } from '@/core/people/people';
import type { Currency } from '@/core/types';
import { pickPhoto } from './pickPhoto';
import { toast } from '@/shared/components/Toast';


export default function NewGroupScreen() {
  const me = useMe();
  const { users, addGroup } = useStore();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('people');
  const [photo, setPhoto] = useState<string>();
  const currency: Currency = 'NPR'; // NPR only for now
  const [members, setMembers] = useState<string[]>([]);
  const [error, setError] = useState('');

  const fail = (msg: string) => { haptics.warn(); setError(msg); };
  const create = () => {
    if (!name.trim()) return fail('Give the group a name');
    if (!members.length) return fail('Add at least one member');
    const g = addGroup({ name: name.trim(), emoji: icon, photo, currency, memberIds: [me, ...members] });
    toast('Group created');
    router.replace(`/group/${g.id}`);
  };
  const choosePhoto = async () => {
    try {
      const uri = await pickPhoto();
      if (uri) setPhoto(uri);
    } catch (e: any) {
      fail(e?.message ?? 'Could not open your photos');
    }
  };

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="w-full max-w-[720px] p-4 pb-16" keyboardShouldPersistTaps="handled">
      <Field label="Group name" value={name} onChangeText={setName} placeholder="e.g. Kathmandu Flatmates" maxLength={80} autoFocus />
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
      {/* Photo and icon are optional: folded away so the form is just name and members */}
      <Disclosure title="Photo and icon" summary={photo ? 'Custom photo' : 'Optional, the group shows an icon'}>
        <View className="mt-1 flex-row items-center gap-3">
          <GroupTile group={{ emoji: icon, photo }} size={48} />
          <Button small variant="secondary" icon="image" title={photo ? 'Change photo' : 'Add photo'} onPress={choosePhoto} />
          {!!photo && <Button small variant="ghost" title="Remove" onPress={() => setPhoto(undefined)} />}
        </View>
        <Text className="mb-2 mt-4 text-[14px] text-muted">Icon</Text>
        <View className="flex-row flex-wrap gap-2">
          {GROUP_ICONS.map((i) => (
            <Pressable
              key={i}
              onPress={() => { if (icon !== i) haptics.select(); setIcon(i); }}
              accessibilityRole="radio"
              accessibilityLabel={i}
              accessibilityState={{ selected: icon === i }}
              className={`h-12 w-12 items-center justify-center rounded-lg ${icon === i ? 'bg-brand-soft' : 'bg-surface-2 active:opacity-80'}`}
            >
              <Icon name={i} size={20} filled={icon === i} color={icon === i ? '#447acb' : '#aaa195'} />
            </Pressable>
          ))}
        </View>
      </Disclosure>
      {!!error && <Banner ok={false} text={error} />}
      <View className="mt-6"><Button title="Create group" onPress={create} /></View>
      <Text className="mt-3 text-center text-[13px] text-muted">Simplify debts is on by default, and you can change it any time</Text>
    </ScrollView>
  );
}
