import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useMe, useStore, useUser } from '@/store';
import { setAvatarRemote, updateProfileRemote } from '@/infrastructure/supabase/repositories/sync.repo';
import { changePassword, hasEmailPassword } from '@/infrastructure/supabase/repositories/auth.repo';
import { Text } from '@/shared/components/Text';
import { Avatar, Banner, Button, Card, Field, confirm, relDate } from '@/shared/components/ui';
import { haptics } from '@/infrastructure/haptics';
import { toast } from '@/shared/components/Toast';
import { passwordProblem, PASSWORD_RULE } from '@/core/auth/password';

/** Your picture, name, email and sync status. Changes show at once; in the cloud they upload behind, and roll back if that fails. */
export function ProfileCard() {
  const me = useMe();
  const user = useUser(me);
  const { session, syncState, lastSyncedAt, updateProfile } = useStore();
  const cloud = session?.mode === 'cloud';
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'' | 'photo'>('');
  const [error, setError] = useState('');

  const run = async (what: 'photo', fn: () => Promise<void>) => {
    setError('');
    setBusy(what);
    try {
      await fn();
    } catch (e: any) {
      haptics.error();
      setError(e?.message ?? 'Something went wrong');
    } finally {
      setBusy('');
    }
  };

  // Optimistic: apply now, upload behind; a failed upload puts the old value back and says why
  const apply = (patch: Parameters<typeof updateProfile>[0], remote: () => Promise<unknown>, failed: string) => {
    const before = { name: user?.name, avatar: user?.avatar };
    updateProfile(patch);
    if (cloud) remote().catch((e: any) => {
      updateProfile(before);
      toast(failed, 'error', e?.message ?? 'Check your connection and try again.');
    });
  };
  const pick = () => run('photo', async () => {
    const web = Platform.OS === 'web';
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6, base64: web });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    const uri = web && a.base64 ? `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}` : a.uri;
    // The local picture shows straight away; the signed server URL replaces it once uploaded
    apply({ avatar: uri }, () => setAvatarRemote(uri).then((url) => updateProfile({ avatar: url })), 'Your photo wasn’t saved');
  });
  const removePhoto = async () => {
    if (!(await confirm('Remove your photo?', 'Your initials show instead.'))) return;
    apply({ avatar: undefined }, () => setAvatarRemote(null), 'Your photo wasn’t removed');
  };
  const saveName = () => {
    const n = name.trim();
    if (!n || n.length > 80) return setError('Use 1 to 80 characters');
    setError('');
    apply({ name: n }, () => updateProfileRemote({ name: n }), 'Your name wasn’t saved');
    haptics.success();
    setEditing(false);
  };

  return (
    <Card>
      <View className="flex-row items-center">
        <Pressable onPress={() => { haptics.tap(); pick(); }} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Change profile photo" className="rounded-full active:opacity-80">
          <Avatar user={user} size={64} />
        </Pressable>
        <View className="ml-3 flex-1">
          <Text className="text-[17px] font-semibold text-ink">{user?.name}</Text>
          <Text className="mt-0.5 text-sm text-muted">{user?.email}</Text>
          <View className="mt-1.5 flex-row items-center">
            <View className={`mr-1.5 h-1.5 w-1.5 rounded-full ${!cloud ? 'bg-muted' : syncState === 'error' ? 'bg-owe' : 'bg-owed'}`} />
            <Text className="text-[13px] text-muted">
              {!cloud ? 'Demo workspace, stored on this device' : syncState === 'syncing' ? 'Syncing' : lastSyncedAt ? `Synced ${relDate(lastSyncedAt).toLowerCase()}` : 'Not synced yet'}
            </Text>
          </View>
        </View>
      </View>
      {editing ? (
        <View className="mt-4">
          <Field label="Your name" value={name} onChangeText={setName} maxLength={80} autoFocus onSubmitEditing={saveName} />
          <View className="flex-row gap-2">
            <View className="flex-1"><Button small variant="secondary" title="Cancel" onPress={() => setEditing(false)} /></View>
            <View className="flex-1"><Button small title="Save name" onPress={saveName} /></View>
          </View>
        </View>
      ) : (
        <View className="mt-4 flex-row flex-wrap gap-2">
          <Button small variant="secondary" icon="create" title="Edit name" onPress={() => { setName(user?.name ?? ''); setEditing(true); }} />
          <Button small variant="secondary" icon="image" title={user?.avatar ? 'Change photo' : 'Add photo'} disabled={!!busy} onPress={pick} />
          {!!user?.avatar && <Button small variant="ghost" title="Remove photo" onPress={removePhoto} />}
        </View>
      )}
      {!!error && <Banner ok={false} text={error} />}
      {!cloud && <Text className="mt-3 text-[13px] text-muted">Demo: your name and photo stay on this device.</Text>}
    </Card>
  );
}

/** Signed in with a cloud account: set a new password (Supabase checks the session). `plain` drops the card, for use inside a Disclosure. */
export function ChangePassword({ plain }: { plain?: boolean } = {}) {
  // Email accounts confirm the current password first; Google-only accounts have none to give
  const [needsCurrent, setNeedsCurrent] = useState<boolean | null>(null);
  useEffect(() => { hasEmailPassword().then(setNeedsCurrent, () => setNeedsCurrent(false)); }, []);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    setMsg(null);
    if (needsCurrent && !current) { haptics.warn(); return setMsg({ ok: false, text: 'Enter your current password' }); }
    const weak = passwordProblem(password);
    if (weak) { haptics.warn(); return setMsg({ ok: false, text: weak }); }
    if (password !== again) { haptics.warn(); return setMsg({ ok: false, text: 'The new password and its confirmation don’t match' }); }
    setBusy(true);
    try {
      await changePassword(needsCurrent ? current : null, password);
      setCurrent('');
      setPassword('');
      setAgain('');
      haptics.success();
      setMsg({ ok: true, text: 'Password changed' });
    } catch (e: any) {
      haptics.error();
      setMsg({ ok: false, text: e?.message ?? 'Could not change the password' });
    } finally {
      setBusy(false);
    }
  };
  const Wrap = plain ? View : Card;
  return (
    <Wrap>
      {needsCurrent && <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />}
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      <Text className="-mt-1.5 mb-3 text-xs leading-4 text-muted">{PASSWORD_RULE}</Text>
      <Field label="Confirm new password" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" onSubmitEditing={save} />
      {msg && <Banner ok={msg.ok} text={msg.text} />}
      <Button variant="secondary" title="Change password" disabled={needsCurrent === null} pending={busy && 'Saving…'} onPress={save} />
    </Wrap>
  );
}
