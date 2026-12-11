import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useStore, useMe } from '@/store';
import { distinguishing, findNameMatches } from '@/core/people/people';
import { Text } from './Text';
import { Avatar, Banner, Button, Field } from './ui';
import type { User } from '@/core/types';

/**
 * Add a participant by typing a name. If anyone already goes by that name, the user picks who they
 * meant (or makes a new guest): people are never merged automatically.
 */
export function AddPersonByName({ onPick, exclude = [], showNote = true, cta = 'Add' }: { onPick: (id: string) => void; exclude?: string[]; showNote?: boolean; cta?: string }) {
  const me = useMe();
  const users = useStore((s) => s.users);
  const addGuest = useStore((s) => s.addGuest);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [matches, setMatches] = useState<User[] | null>(null);
  const [error, setError] = useState('');

  const reset = () => {
    setName('');
    setNote('');
    setMatches(null);
  };
  const pick = (id: string) => {
    onPick(id);
    reset();
  };
  const createGuest = () => pick(addGuest(name, note).id);
  const submit = () => {
    setError('');
    if (!name.trim()) return setError('Type their name');
    if (name.trim().length > 80) return setError('Keep the name under 80 characters');
    // Matches include people already added, so a same-named second guest is never created silently.
    const found = findNameMatches(users.filter((u) => u.id !== me), name);
    if (found.length) setMatches(found);
    else createGuest();
  };

  if (matches) {
    return (
      <View className="mt-2 rounded-2xl border border-line bg-surface p-3">
        <Text className="mb-2 text-sm text-ink">
          {matches.length === 1 ? 'Someone' : `${matches.length} people`} already go{matches.length === 1 ? 'es' : ''} by “{name.trim()}”. Who did you mean?
        </Text>
        {matches.map((u) => {
          const added = exclude.includes(u.id);
          return (
            <Pressable key={u.id} disabled={added} onPress={() => pick(u.id)} accessibilityRole="button" accessibilityState={{ disabled: added }}
              className={`mb-2 min-h-12 flex-row items-center rounded-xl bg-surface-2 p-2 active:opacity-80 ${added ? 'opacity-60' : ''}`}>
              <Avatar user={u} size={32} />
              <View className="ml-3 flex-1">
                <Text className="text-[15px] font-medium text-ink">{u.name}</Text>
                <Text className="text-xs text-muted" numberOfLines={1}>{added ? 'Already added' : distinguishing(u, me)}</Text>
              </View>
            </Pressable>
          );
        })}
        <View className="mt-1 flex-row gap-2">
          <View className="flex-1"><Button small variant="secondary" icon="person-add" title={`New person “${name.trim()}”`} onPress={createGuest} /></View>
          <Button small variant="ghost" title="Cancel" onPress={() => setMatches(null)} />
        </View>
      </View>
    );
  }

  return (
    <View className="mt-2">
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Hari Thapa" maxLength={80} onSubmitEditing={submit} />
      {showNote && <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Phone, or how you know them" maxLength={200} />}
      {!!error && <Banner ok={false} text={error} />}
      <Button variant="secondary" icon="person-add" title={cta} onPress={submit} />
      {showNote && <Text className="mt-2 text-xs text-muted">A guest doesn’t need a SplitEase account. You can link them to one later.</Text>}
    </View>
  );
}
