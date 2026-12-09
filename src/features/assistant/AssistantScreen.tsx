import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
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
import { Banner, Button, Card, Pill, SectionTitle, goBack } from '@/shared/components/ui';
import { groupIcon } from '@/shared/components/icons';
import { LLM_ASSIST } from '@/config/env';

const EXAMPLES = [
  'I had lunch with Rahul and Sita. The total bill was Rs. 1,200.',
  'We ordered pizza for Rs. 2,500. I had two slices, Rahul had three, and Sita had one.',
  'I paid Rs. 800 for coffee for me and two friends.',
  'Yesterday, I bought groceries for Rs. 3,000. Split equally between the roommates.',
];
const METHOD = { equal: 'Split equally', shares: 'Split by portions', exact: 'Exact amounts', percent: 'Percentages', adjust: 'Adjustments', items: 'By item' };

/**
 * Type a description -> draft expense. Names are matched to your people (or offered as new guests),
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

  const read = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const r = await parseDescription(text, { defaultCurrency, knownNames: users.filter((u) => u.id !== me).map((u) => u.name) });
    setBusy(false);
    const hinted = resolveGroupHint(r.parsed.groupHint, groups);
    setChoices({ groupId: params.groupId ?? (!params.friendId && hinted.length === 1 ? hinted[0].id : null), picks: {}, friendId: params.friendId });
    setResult({ ...r, text });
  };

  const draft = useMemo(() => (result ? buildDraft(result.parsed, ctx, choices) : null), [result, choices, users, groups, me]); // eslint-disable-line react-hooks/exhaustive-deps -- ctx is a new object every render, so its parts (users, groups, me) are listed instead; follow-up: defaultCurrency (also in ctx) isn't listed
  const group = groups.find((g) => g.id === choices.groupId);
  const hinted = result ? resolveGroupHint(result.parsed.groupHint, groups) : [];
  const candidates = group ? users.filter((u) => group.memberIds.includes(u.id)) : users;
  const who = (id: string) => (id === me ? 'You' : id.startsWith(GUEST_PREFIX) ? `${id.slice(GUEST_PREFIX.length)} (new guest)` : labelFor(users.find((u) => u.id === id) ?? { id, name: '?', email: '', color: '' }, users, me));
  const setPick = (name: string, pick: string) => setChoices((c) => ({ ...c, picks: { ...c.picks, [name]: pick }, participantIds: undefined }));
  const toggle = (id: string) => {
    if (!draft) return;
    const cur = choices.participantIds ?? draft.participantIds;
    setChoices({ ...choices, participantIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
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
      return;
    }
    setSaveError(null);
    leaving.current = true;
    logAssistantSession(result.text, result.source, result.parsed, 'confirmed', e.id).catch(() => {});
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
  const people = draft ? [...new Set([...candidates.map((u) => u.id), ...draft.participantIds])] : [];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: 'Describe an expense' }} />
      <ScrollView contentContainerClassName="px-4 pb-16 pt-2" keyboardShouldPersistTaps="handled">
        <Text className="mt-2 text-sm leading-5 text-muted">
          Write it the way you’d say it. It’s read on this device{LLM_ASSIST === '1' && session?.mode === 'cloud' ? ' (or by your free online helper, if set up)' : ''}, and you check everything before it’s added.
        </Text>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={EXAMPLES[0]}
          placeholderTextColor="#777777"
          multiline
          maxLength={1000}
          accessibilityLabel="Expense description"
          className="mt-3 min-h-24 rounded-xl border border-line bg-surface p-3 text-base text-ink focus:border-brand"
          style={{ textAlignVertical: 'top' }}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2">
          {EXAMPLES.map((x, i) => <Pill key={x} label={`Example ${i + 1}`} onPress={() => setText(x)} />)}
        </ScrollView>
        <View className="mt-3"><Button title="Read it" pending={busy && 'Reading…'} disabled={!text.trim()} onPress={read} /></View>
        {result && result.text !== text && <Text className="mt-2 text-xs text-muted">You changed the text: tap “Read it” again to update the draft.</Text>}

        {draft && result && (
          <View>
            {result.note && <Banner ok={false} text={result.note} />}

            <SectionTitle>Group</SectionTitle>
            {result.parsed.groupHint && !group && (
              <Text className="mb-2 text-sm text-owe">
                “{result.parsed.groupHint}” could be {hinted.length ? hinted.map((g) => g.name).join(' or ') : 'any group'}: pick one.
              </Text>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Pill icon="person" label="No group" active={!choices.groupId} onPress={() => setChoices({ groupId: null, picks: choices.picks, friendId: params.friendId })} />
              {[...hinted, ...groups.filter((g) => !hinted.includes(g))].map((g) => (
                <Pill key={g.id} icon={groupIcon(g.emoji)} label={g.name} active={choices.groupId === g.id} onPress={() => setChoices({ groupId: g.id, picks: choices.picks })} />
              ))}
            </ScrollView>

            {draft.resolutions.filter((r) => r.status !== 'unique').map((r) => (
              <View key={r.name} className="mt-4">
                <Text className="mb-2 text-sm text-ink">
                  {r.status === 'ambiguous' ? `Which ${r.name}?` : `“${r.name}” isn’t ${group ? `in ${group.name}` : 'one of your people'}: pick someone, or add a guest (no account is created)`}
                </Text>
                <View className="flex-row flex-wrap gap-y-2">
                  {(r.status === 'unknown' ? candidates.filter((u) => u.id !== me).slice(0, 8) : r.matches).map((u) => (
                    <Pill key={u.id} label={labelFor(u, users, me)} active={choices.picks[r.name] === u.id} onPress={() => setPick(r.name, u.id)} />
                  ))}
                  <Pill icon="person-add" label={`Add “${r.name}” as a guest`} active={choices.picks[r.name] === 'guest'} onPress={() => setPick(r.name, 'guest')} />
                </View>
              </View>
            ))}

            <SectionTitle>Who shares it</SectionTitle>
            <View className="flex-row flex-wrap gap-y-2">
              {people.map((id) => <Pill key={id} label={who(id)} active={draft.participantIds.includes(id)} onPress={() => toggle(id)} />)}
            </View>

            <SectionTitle>Paid by</SectionTitle>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {[...new Set([me, ...draft.participantIds, ...(group?.memberIds ?? [])])].map((id) => (
                <Pill key={id} label={who(id)} active={draft.payerId === id} onPress={() => setChoices({ ...choices, payerId: id })} />
              ))}
            </ScrollView>

            <SectionTitle right={<Text className="text-xs text-muted">{result.source === 'llm' ? 'Read by your online helper' : 'Read offline'}</Text>}>Draft</SectionTitle>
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
              <Button title="Confirm & Add Expense" disabled={draft.errors.length > 0} onPress={confirm} />
              <Button variant="secondary" title="Edit Split" disabled={!prefill} onPress={editSplit} />
              {!prefill && <Text className="text-xs text-muted">Edit Split works with people already in your list. Pick someone instead of a new guest, or confirm here to add the guest.</Text>}
              <Button variant="ghost" title="Cancel" onPress={cancel} />
            </View>
          </View>
        )}
        {!draft && <View className="mt-6"><Button variant="ghost" title="Cancel" onPress={cancel} /></View>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
