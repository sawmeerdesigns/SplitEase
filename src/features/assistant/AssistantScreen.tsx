import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMe, useStore } from '@/store';
import { logAssistantSession, parseDescription } from '@/infrastructure/assistant/assistant';
import { putPrefill } from '@/features/expenses';
import { buildDraft, confirmDraft, draftToPrefill, GUEST_PREFIX, resolveGroupHint, type DraftChoices, type DraftContext } from '.';
import type { ParsedExpense } from '@/core/parsing/expenseParser';
import { CATEGORIES } from '@/core/categories/categories';
import { formatMoney } from '@/core/money/currency';
import { labelFor } from '@/core/people/people';
import { uid } from '@/core/ids/id';
import { Text } from '@/shared/components/Text';
import { Banner, Button, Card, Pill, SectionTitle, goBack, Input } from '@/shared/components/ui';
import { FriendPicker } from '@/shared/components/RecentPicker';
import { VoiceInput } from './VoiceInput';
import { LLM_ASSIST } from '@/config/env';
import { toast } from '@/shared/components/Toast';

const VOICE_WORDS = ['momo', 'chowmein', 'dal bhat', 'thakali', 'khaja', 'chiya', 'Pathao', 'inDrive', 'rupees', 'hajar', 'saya', 'lakh', 'maile tire', 'sanga'];
const METHOD = { equal: 'Split equally', shares: 'Split by portions', exact: 'Exact amounts', percent: 'Percentages', adjust: 'Adjustments', items: 'By item' };

/**
 * Say or type a description -> draft expense. Names are matched to your friends (a new name is offered to add),
 * every amount is recomputed by the split calculator, and nothing is saved before "Confirm & Add Expense".
 */
export default function AssistantScreen() {
  const params = useLocalSearchParams<{ groupId?: string; friendId?: string }>();
  const me = useMe();
  const { users, groups, defaultCurrency, session, saveExpense, addGuest } = useStore();
  const leaving = useRef(false); // a double tap must not add the expense (or its guests) twice
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<{ parsed: ParsedExpense; source: 'local' | 'llm'; note?: string; text: string } | null>(null);
  const [choices, setChoices] = useState<DraftChoices>({ groupId: params.groupId ?? null, picks: {}, friendId: params.friendId });
  const ctx: DraftContext = { me, users, groups, defaultCurrency };
  // Words the on-device recognizer should expect: your people's and groups' names first, then everyday words
  const voiceHints = useMemo(() => [
    ...users.filter((u) => u.id !== me).flatMap((u) => [u.name, u.name.trim().split(/\s+/)[0]]),
    ...groups.map((g) => g.name),
    ...VOICE_WORDS,
  ], [users, groups, me]);

  const read = async (t = text) => {
    if (!t.trim()) return;
    setBusy(true);
    const r = await parseDescription(t, { defaultCurrency, knownNames: users.filter((u) => u.id !== me).map((u) => u.name), knownGroups: groups.map((g) => g.name) });
    setBusy(false);
    const hinted = resolveGroupHint(r.parsed.groupHint, groups);
    setChoices({ groupId: params.groupId ?? (!params.friendId && hinted.length === 1 ? hinted[0].id : null), picks: {}, friendId: params.friendId });
    setResult({ ...r, text: t });
  };

  const draft = useMemo(() => (result ? buildDraft(result.parsed, ctx, choices) : null), [result, choices, users, groups, me]); // eslint-disable-line react-hooks/exhaustive-deps -- ctx is a new object every render, so its parts (users, groups, me) are listed instead; follow-up: defaultCurrency (also in ctx) isn't listed
  const group = groups.find((g) => g.id === choices.groupId);
  const who = (id: string) => (id === me ? 'You' : id.startsWith(GUEST_PREFIX) ? `${id.slice(GUEST_PREFIX.length)} (new guest)` : labelFor(users.find((u) => u.id === id) ?? { id, name: '?', email: '', color: '' }, users, me));
  const setPick = (name: string, pick: string) => setChoices((c) => ({ ...c, picks: { ...c.picks, [name]: pick }, participantIds: undefined }));
  // "You mentioned Samyak, who isn't in your friends. Add them?" Adding is what the person just asked for.
  const addPerson = (name: string) => {
    const u = addGuest(name.trim(), 'Added from the assistant');
    if (group) useStore.getState().addMembers(group.id, [u.id]);
    setPick(name, u.id);
  };

  const confirm = () => {
    if (!draft || !result || leaving.current) return;
    let e;
    try {
      e = confirmDraft(draft, ctx, {
        addGuest: (name) => addGuest(name, 'Added from the assistant'),
        addGroupMembers: (gid, ids) => useStore.getState().addMembers(gid, ids),
        saveExpense,
        newId: uid,
      }); // validates before its first write and throws on a bad draft, so a failed tap can be retried
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save this expense.');
      toast('Couldn’t add the expense', 'error');
      return;
    }
    setSaveError(null);
    leaving.current = true;
    logAssistantSession(result.text, result.source, result.parsed, 'confirmed', e.id).catch(() => {});
    toast('Expense added');
    router.replace(`/expense/${e.id}`);
  };

  // Writes nothing: Add Expense saves only on its own confirm. New guests are created only by Confirm here.
  const prefill = draft ? draftToPrefill(draft, me) : null;
  const editSplit = () => {
    if (!prefill || !result || leaving.current) return;
    leaving.current = true;
    const key = putPrefill(prefill);
    logAssistantSession(result.text, result.source, result.parsed, 'edited').catch(() => {});
    router.replace({ pathname: '/expense/add', params: { prefill: key } });
  };

  const cancel = () => {
    if (result) logAssistantSession(result.text, result.source, result.parsed, 'cancelled').catch(() => {});
    goBack();
  };

  const fmt = (v: number) => (draft ? formatMoney(v, draft.currency) : '');

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: 'Describe an expense' }} />
      <ScrollView contentContainerClassName="px-4 pb-16 pt-2" keyboardShouldPersistTaps="handled">
        <View className="mt-4"><VoiceInput onText={setText} onDone={(t) => read(t)} hints={voiceHints} /></View>
        <Input
          value={text}
          onChangeText={setText}
          placeholder="Or type it here"
          multiline
          maxLength={1000}
          accessibilityLabel="Expense description"
          className="mt-4 min-h-24 rounded-xl border bg-surface p-3 text-[16px] text-ink"
          style={{ textAlignVertical: 'top' }}
        />
        <Text className="mt-2 text-xs text-muted">
          Read on this device{LLM_ASSIST === '1' && session?.mode === 'cloud' ? ' (or by your online helper, if set up)' : ''}. Nothing is added until you confirm.
        </Text>
        <View className="mt-3"><Button title="Read it" pending={busy && 'Reading…'} disabled={!text.trim()} onPress={() => read()} /></View>
        {result && result.text !== text && <Text className="mt-2 text-xs text-muted">You changed the text: tap “Read it” again to update the draft.</Text>}

        {draft && result && (
          <View>
            {result.note && <Banner ok={false} text={result.note} />}

            {draft.resolutions.filter((r) => r.status !== 'unique').map((r) => r.status === 'unknown' ? (
              <Card key={r.name} className="mt-4">
                <Text className="text-[15px] leading-5 text-ink">You mentioned “{r.name}”, but they’re not in your friends. Add {r.name}?</Text>
                <View className="mt-3"><Button icon="person-add" title={`Add ${r.name}`} onPress={() => addPerson(r.name)} /></View>
                <Text className="mb-1 mt-4 text-xs text-muted">Or pick who you meant</Text>
                <FriendPicker selected={choices.picks[r.name] ? [choices.picks[r.name]] : []} onToggle={(id) => setPick(r.name, id)} />
              </Card>
            ) : (
              <View key={r.name} className="mt-4">
                <Text className="mb-2 text-sm text-ink">Which {r.name}?</Text>
                <View className="flex-row flex-wrap gap-y-2">
                  {r.matches.map((u) => <Pill key={u.id} label={labelFor(u, users, me)} active={choices.picks[r.name] === u.id} onPress={() => setPick(r.name, u.id)} />)}
                </View>
              </View>
            ))}

            <SectionTitle>Paid by</SectionTitle>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {[...new Set([me, ...draft.participantIds, ...(group?.memberIds ?? [])])].map((id) => (
                <Pill key={id} label={who(id)} active={draft.payerId === id} onPress={() => setChoices({ ...choices, payerId: id })} />
              ))}
            </ScrollView>

            <SectionTitle right={<Text className="text-xs text-muted">{result.source === 'llm' ? 'Read by your online helper' : 'Read offline'}</Text>}>Final draft</SectionTitle>
            <Card>
              <Text className="text-[17px] font-medium text-ink">{draft.title}</Text>
              <Text className="mt-0.5 text-[26px] font-semibold text-ink">{draft.amount > 0 ? fmt(draft.amount) : 'Amount missing'}</Text>
              <Text className="mt-1 text-xs text-muted">
                {CATEGORIES[draft.category].label} · {draft.date} · {METHOD[draft.mode]} · paid by {who(draft.payerId)}{group ? ` · ${group.name}` : ''}
              </Text>
              <View className="mt-3 gap-1.5">
                {draft.splits.map((s) => (
                  <View key={s.userId} className="flex-row justify-between">
                    <Text className="text-[15px] text-ink">{who(s.userId)}{draft.mode === 'shares' ? ` · ${draft.inputs.find((i) => i.userId === s.userId)?.value ?? 0} portions` : ''}</Text>
                    <Text className="text-[15px] font-medium text-ink">{fmt(s.amount)}</Text>
                  </View>
                ))}
              </View>
            </Card>
            {draft.fallback && <Banner ok={false} text={draft.fallback} />}
            {draft.errors.map((e) => <Banner key={e} ok={false} text={e} />)}
            {saveError && <Banner ok={false} text={saveError} />}
            {draft.warnings.map((w) => <Text key={w} className="mt-2 text-xs text-muted">• {w}</Text>)}

            <View className="mt-6 gap-3">
              <Text className="text-center text-sm text-muted">Is this right?</Text>
              <Button title="Confirm and add" disabled={draft.errors.length > 0} onPress={confirm} />
              <Button variant="secondary" icon="create" title="Edit" disabled={!prefill} onPress={editSplit} />
              <Button variant="ghost" title="Cancel" onPress={cancel} />
            </View>
          </View>
        )}
        {!draft && <View className="mt-6"><Button variant="ghost" title="Cancel" onPress={cancel} /></View>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
