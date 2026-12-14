import { useState } from 'react';
import { Platform, View } from 'react-native';
import { scanFromURLAsync } from 'expo-camera';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { parseFriendLink } from '@/core/sharing/friendLink';
import { router, useLocalSearchParams } from 'expo-router';
import { useStore } from '@/store';
import { findProfileByEmail } from '@/infrastructure/supabase/repositories/friends.repo';
import { Text } from '@/shared/components/Text';
import { AddPersonByName } from '@/shared/components/AddPersonByName';
import { Banner, Button, Field, Footer, KeyboardScreen, KeyboardScroll, Segmented, goBack } from '@/shared/components/ui';
import { toast } from '@/shared/components/Toast';
import { haptics } from '@/infrastructure/haptics';

export default function AddFriendScreen() {
  const { session, users, hiddenFriendIds, addFriend } = useStore();
  // A scanned profile QR (or a friend link) opens this screen with their email.
  const { email: scanned } = useLocalSearchParams<{ email?: string }>();
  const [kind, setKind] = useState<'guest' | 'account'>(scanned ? 'account' : 'guest');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(scanned ?? '');
  const [error, setErrorText] = useState('');
  // Every problem shown here is a validation or lookup failure: a soft warning buzz with it
  const setError = (m: string) => { if (m) haptics.warn(); setErrorText(m); };
  const [busy, setBusy] = useState(false);

  // Web has no camera scanner: read the friend's profile QR from a screenshot or photo instead.
  const uploadQr = async () => {
    setError('');
    const r = await launchImageLibraryAsync({ mediaTypes: ['images'] });
    if (r.canceled) return;
    setKind('account'); // a profile QR is always an account; errors show in that tab
    try {
      const [hit] = await scanFromURLAsync(r.assets[0].uri, ['qr']);
      const found = hit && parseFriendLink(hit.data);
      if (!found) return setError(hit ? 'That isn’t a fracX profile QR. Ask your friend for the QR in their Profile → Your QR' : 'No QR code found in that image');
      setEmail(found);
    } catch {
      setError('Couldn’t read that image. Try a clearer screenshot of the QR');
    }
  };

  const save = async () => {
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address');
    const known = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (known?.id === session?.userId) return setError('That’s your own email');
    if (known && !hiddenFriendIds.includes(known.id)) return setError(`${known.name} is already your friend`);
    if (known) {
      addFriend(known); // removed earlier: back on the list
      toast('Friend added');
      return goBack('/friends');
    }
    if (session?.mode === 'cloud') {
      setBusy(true);
      try {
        const p = await findProfileByEmail(email);
        if (!p) return setError('No fracX account uses that email yet. Add them as a guest instead, and link them once they sign up');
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
    toast('Friend added');
    goBack('/friends');
  };

  return (
    <KeyboardScreen>
    <KeyboardScroll contentContainerClassName="p-4">
      {Platform.OS === 'web'
        ? <Button variant="secondary" icon="qr-code" title="Upload their QR code" onPress={uploadQr} />
        : <Button variant="secondary" icon="qr-code" title="Scan their QR code" onPress={() => router.push('/friend/scan')} />}
      <View className="h-4" />
      <Segmented value={kind} onChange={setKind} options={[{ value: 'guest', label: 'Guest (no account)' }, { value: 'account', label: 'Has an account' }]} />
      {kind === 'guest' ? (
        <AddPersonByName cta="Add guest" onPick={(id) => router.replace(`/friend/${id}`)} />
      ) : (
        <View className="mt-4">
          {session?.mode !== 'cloud' && <Field label="Name" value={name} onChangeText={setName} placeholder="Friend's name" autoFocus returnKeyType="next" />}
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="friend@example.com" autoCapitalize="none" keyboardType="email-address" returnKeyType="done" onSubmitEditing={save} />
          {session?.mode === 'cloud' && <Text className="mb-3 text-[13px] text-muted">They need a fracX account so expenses sync to them. No account? Add them as a guest.</Text>}
          {!!error && <Banner ok={false} text={error} />}
        </View>
      )}
    </KeyboardScroll>
    {kind === 'account' && <Footer><Button title="Add friend" pending={busy && 'Finding account…'} onPress={save} /></Footer>}
    </KeyboardScreen>
  );
}
