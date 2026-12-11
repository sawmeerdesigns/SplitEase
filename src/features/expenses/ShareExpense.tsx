import { type ComponentRef, useRef, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { useStore } from '@/store';
import { expenseSettled, expenseSummaryText, localDate, sharedSummary } from '@/core/sharing/expenseSummary';
import { WEB_URL } from '@/config/env';
import { publishSummary } from '@/infrastructure/supabase/repositories/share.repo';
import { pairwiseDebts } from '@/core/debt-simplification/debtSimplifier';
import { CATEGORIES } from '@/core/categories/categories';
import { formatMoney } from '@/core/money/currency';
import { saveImageToDevice, shareImage } from '@/infrastructure/share-image/index';
import { Text } from '@/shared/components/Text';
import { Banner, Button, Disclosure } from '@/shared/components/ui';
import type { Expense } from '@/core/types';

/**
 * Share an expense as text (native share sheet) or as a branded image card (captured from the view below,
 * then shared or saved). Both carry only what the expense screen already shows: no emails, notes, comments or receipt.
 */
export function ShareExpense({ e }: { e: Expense }) {
  const { users, groups, expenses, settlements, session } = useStore();
  const card = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState<'' | 'image' | 'save' | 'link'>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const group = groups.find((g) => g.id === e.groupId) ?? null;
  const name = (id: string) => users.find((u) => u.id === id)?.name;
  const nm = (id: string) => name(id) ?? 'Someone';
  const settled = expenseSettled({ expenses, settlements }, e);
  const text = expenseSummaryText(e, { group, name, settled });
  const money = (v: number) => formatMoney(v, e.currency);
  const fileName = 'splitease-expense.png';

  const shareText = async () => {
    setMsg(null);
    try {
      await Share.share({ title: e.description, message: text });
    } catch (err: any) {
      if (err?.name === 'AbortError') return; // web share sheet closed
      setMsg({ ok: false, text: 'No share sheet here. Use Image or Save instead.' });
    }
  };
  // Public link (/s/<token> on the web app): anyone can open it, no account needed. Cloud accounts only.
  const base = WEB_URL ?? (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined);
  const shareLink = async () => {
    setMsg(null);
    if (!base) return setMsg({ ok: false, text: 'Links need the web app’s address (EXPO_PUBLIC_WEB_URL) in this build.' });
    setBusy('link');
    try {
      const token = await publishSummary(e.id, sharedSummary(e, { group, name, settled, category: CATEGORIES[e.category].label }));
      const url = `${base}/s/${token}`;
      await Share.share(Platform.OS === 'ios' ? { url, message: e.description } : { title: e.description, message: url }).catch(() => setMsg({ ok: true, text: url }));
    } catch {
      setMsg({ ok: false, text: 'Couldn’t create a link. Check you’re online and the expense has synced, then try again.' });
    } finally {
      setBusy('');
    }
  };
  const image = async (what: 'image' | 'save') => {
    setMsg(null);
    setBusy(what);
    try {
      const uri = await captureRef(card.current as never, { format: 'png', quality: 1, result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile' });
      if (what === 'save') {
        const r = await saveImageToDevice(uri, fileName);
        setMsg(r === 'saved' ? { ok: true, text: Platform.OS === 'web' ? 'Downloaded' : 'Saved to your photos' } : { ok: false, text: 'Allow photo access in Settings to save it' });
      } else {
        const r = await shareImage(uri, fileName, e.description);
        if (r === 'downloaded') setMsg({ ok: true, text: 'Sharing images isn’t supported in this browser, so it was downloaded' });
      }
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message ?? 'Could not create the image' });
    } finally {
      setBusy('');
    }
  };

  return (
    <Disclosure title="Share summary" summary="As text, a link, or an image to share or save">
      <View className="mt-3 flex-row gap-2">
        <View className="flex-1"><Button small variant="secondary" icon="share-social" title="Text" onPress={shareText} /></View>
        {session?.mode === 'cloud' && <View className="flex-1"><Button small variant="secondary" icon="link" title="Link" pending={busy === 'link' && 'Creating…'} onPress={shareLink} /></View>}
        <View className="flex-1"><Button small variant="secondary" icon="image" title="Image" pending={busy === 'image' && 'Preparing…'} onPress={() => image('image')} /></View>
        <View className="flex-1"><Button small variant="secondary" icon="download" title="Save" pending={busy === 'save' && 'Saving…'} onPress={() => image('save')} /></View>
      </View>
      {msg && <Banner ok={msg.ok} text={msg.text} />}

      {/* The image card: a plain view with solid colours so the capture matches on every platform */}
      <View ref={card} collapsable={false} style={{ backgroundColor: '#191919' }} className="mt-3 rounded-2xl border border-line p-5">
        <View className="mb-4 flex-row items-center">
          <View className="h-6 w-6 flex-row overflow-hidden rounded-full">
            <View className="flex-1 bg-owed" />
            <View className="w-0.5 bg-canvas" />
            <View className="flex-1 bg-ink" />
          </View>
          <Text className="ml-2 text-[15px] font-semibold text-ink">SplitEase</Text>
          <Text className="ml-auto text-xs text-muted">{localDate(e.date)}</Text>
        </View>
        <Text className="text-[13px] text-muted">{CATEGORIES[e.category].label} · {group?.name ?? 'Non-group expense'}</Text>
        <Text className="mt-1 text-[17px] font-semibold text-ink">{e.description}</Text>
        <Text className="mt-1 text-[28px] font-semibold tracking-tight text-ink">{money(e.amount)} <Text className="text-sm font-normal text-muted">{e.currency}</Text></Text>
        {e.originalCurrency !== e.currency && <Text className="text-xs text-muted">Entered as {formatMoney(e.originalAmount, e.originalCurrency)} {e.originalCurrency}</Text>}
        <Text className="mt-2 text-sm text-muted">Paid by <Text className="text-ink">{e.payers.filter((p) => p.amount).map((p) => nm(p.userId)).join(', ')}</Text></Text>

        <View className="mt-4 border-t border-line pt-3">
          {e.splits.map((s) => (
            <View key={s.userId} className="flex-row justify-between py-0.5">
              <Text className="text-sm text-ink">{nm(s.userId)}</Text>
              <Text className="text-sm text-ink">{money(s.amount)}</Text>
            </View>
          ))}
        </View>
        <View className="mt-3 border-t border-line pt-3">
          {pairwiseDebts([e]).map((t) => (
            <Text key={`${t.from}-${t.to}`} className="py-0.5 text-[13px] text-muted">{nm(t.from)} owes {nm(t.to)} <Text className="text-ink">{money(t.amount)}</Text></Text>
          ))}
          <Text className={`mt-2 text-[13px] font-medium ${settled ? 'text-owed' : 'text-brand'}`}>{settled ? 'Settled up' : 'Not settled yet'}</Text>
        </View>
      </View>
    </Disclosure>
  );
}
