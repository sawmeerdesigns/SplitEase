import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useStore } from '../store';
import { findProfileByEmail } from '../services/sync';
import { Text } from '../components/Text';
import { Banner, Button, Field, goBack } from '../components/ui';

export default function AddFriendScreen() {
  const { session, users, addFriend } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address');
    const known = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (known?.id === session?.userId) return setError('That’s your own email');
    if (known) return setError(`${known.name} is already your friend`);
    if (session?.mode === 'cloud') {
      setBusy(true);
      try {
        const p = await findProfileByEmail(email);
        if (!p) return setError('No SplitEase account uses that email yet. Ask them to sign up first');
        addFriend(p);
      } catch (e: any) {
        return setError(e?.message ?? 'Lookup failed');
      } finally {
        setBusy(false);
      }
    } else {
      if (!name.trim()) return setError('Enter their name');
      addFriend({ name: name.trim(), email: email.trim(), color: '' });
    }
    goBack('/friends');
  };

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="p-4" keyboardShouldPersistTaps="handled">
      {session?.mode !== 'cloud' && <Field label="Name" value={name} onChangeText={setName} placeholder="Friend's name" autoFocus />}
      <Field label="Email" value={email} onChangeText={setEmail} placeholder="friend@example.com" autoCapitalize="none" keyboardType="email-address" />
      {session?.mode === 'cloud' && <Text className="mb-3 text-xs text-muted">Your friend needs a SplitEase account so expenses sync to them.</Text>}
      {!!error && <Banner ok={false} text={error} />}
      <View className="mt-2"><Button title="Add friend" pending={busy && 'Finding account…'} onPress={save} /></View>
    </ScrollView>
  );
}
