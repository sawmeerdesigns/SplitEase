import { useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useStore } from '@/store';
import { WEB_URL } from '@/config/env';
import { formatMoney } from '@/core/money/currency';
import { balanceShareText, friendShare, groupShare } from '@/core/sharing/balanceShare';
import { demoShareToken, knownShareToken, linkPayees, linkQrNames, shareBalance, stopBalanceShare, type ShareKind } from '@/infrastructure/supabase/repositories/balanceShare.repo';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { Banner, Button, confirm } from '@/shared/components/ui';
import { Sheet } from '@/shared/components/Sheet';
import { toast } from '@/shared/components/Toast';
import { UNREADABLE_PHOTO, imageDecodes } from '@/shared/imageDecodes';
import { haptics } from '@/infrastructure/haptics';

const base = WEB_URL ?? (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined);

/** "Share" on a group or a friend: opens the sheet below. */
export function ShareBalanceButton({ kind, subjectId, small = true }: { kind: ShareKind; subjectId: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button small={small} variant="secondary" icon="share-social" title="Share balances" onPress={() => setOpen(true)} />
      {open && <ShareBalanceSheet kind={kind} subjectId={subjectId} onClose={() => setOpen(false)} />}
    </>
  );
}

type Step = { at: 'loading' } | { at: 'qr'; payee: string; left: string[] } | { at: 'ready'; url: string } | { at: 'error'; text: string } | { at: 'local' };

/**
 * Makes (or refreshes) a public link: who had what, who owes what, and the QR of each person who paid.
 * When someone who paid has no QR on their profile, the sharer is asked to upload one for this link first.
 */
function ShareBalanceSheet({ kind, subjectId, onClose }: { kind: ShareKind; subjectId: string; onClose: () => void }) {
  const cloud = useStore((s) => s.session?.mode === 'cloud');
  const [cached] = useState(() => (cloud && base ? knownShareToken(kind, subjectId) : undefined));
  const [step, setStep] = useState<Step>(() => !cloud ? { at: 'local' }
    : !base ? { at: 'error', text: 'Links need the web app’s address (EXPO_PUBLIC_WEB_URL) in this build' }
    : cached ? { at: 'ready', url: `${base}/b/${cached}` } : { at: 'loading' });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const publish = async (upload?: { payee: string; image: string }) => {
    try {
      const token = await shareBalance(kind, subjectId, upload);
      return `${base}/b/${token}`;
    } catch (e: any) {
      // A link already showing keeps working with its last numbers; say the refresh failed instead of taking it away
      if (cached) setMsg({ ok: false, text: e?.message ?? 'Couldn’t update the link. It still shows the last numbers' });
      else setStep({ at: 'error', text: e?.message ?? 'Couldn’t create the link. Check you’re online and try again' });
      return null;
    }
  };
  const next = async (left: string[]) => {
    if (left.length) return setStep({ at: 'qr', payee: left[0], left: left.slice(1) });
    const url = await publish();
    if (url) setStep({ at: 'ready', url });
  };

  useEffect(() => {
    if (step.at !== 'loading' && !cached) return;
    (async () => {
      const have = await linkQrNames(kind, subjectId).catch(() => [] as string[]);
      await next(linkPayees(kind, subjectId).filter((p) => !p.hasProfileQr && !have.includes(p.name)).map((p) => p.name));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uploadQr = async (payee: string, left: string[]) => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true });
    if (r.canceled || !r.assets[0]?.base64) return;
    const a = r.assets[0];
    const image = `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}`;
    if (!(await imageDecodes(image))) return setMsg({ ok: false, text: UNREADABLE_PHOTO });
    setMsg(null);
    setBusy('upload');
    const url = await publish({ payee, image });
    setBusy('');
    if (url) await next(left);
  };

  const shareUrl = async (url: string) => {
    setMsg(null);
    try {
      if (Platform.OS === 'web' && !navigator.share) {
        await navigator.clipboard.writeText(url);
        return setMsg({ ok: true, text: 'Link copied' });
      }
      await Share.share(Platform.OS === 'ios' ? { url } : { message: url });
    } catch (e: any) {
      if (e?.name !== 'AbortError') setMsg({ ok: true, text: url });
    }
  };
  const copy = async (url: string) => {
    await navigator.clipboard.writeText(url).then(() => { haptics.success(); setMsg({ ok: true, text: 'Link copied' }); }, () => setMsg({ ok: true, text: url }));
  };
  const stop = async () => {
    if (!(await confirm('Stop sharing?', 'The link stops working for everyone who has it.'))) return;
    setBusy('stop');
    try {
      await stopBalanceShare(kind, subjectId);
      toast('Sharing stopped', 'success', 'The link no longer works');
      onClose();
    } catch {
      setMsg({ ok: false, text: 'Couldn’t turn the link off. Check you’re online and try again' });
    } finally {
      setBusy('');
    }
  };
  // Demo or signed-out data: no public links, so share the who-pays-whom text instead.
  const shareText = async () => {
    const s = useStore.getState();
    const me = s.session?.userId ?? '';
    const d = { expenses: s.expenses, settlements: s.settlements };
    const g = s.groups.find((x) => x.id === subjectId);
    const sum = kind === 'group' ? g && groupShare(d, g, s.users, me) : friendShare(d, s.groups, s.users, me, subjectId, s.defaultCurrency);
    if (sum) await Share.share({ message: balanceShareText(sum, (v) => formatMoney(v, sum.currency)) }).catch(() => {});
  };

  return (
    <Sheet title="Share balances" onClose={onClose}>
      <View className="gap-3">
        {/* Loading: the ready layout's shape (link box, button), so the sheet doesn't jump */}
        {step.at === 'loading' && (
          <View accessibilityLabel="Making the link" accessibilityRole="progressbar" className="gap-3">
            <View className="rounded-xl bg-surface p-4"><View className="h-3 w-56 rounded-md bg-surface-2" /><View className="mt-3 h-4 w-full rounded-md bg-surface-2" /></View>
            <View className="h-11 rounded-lg bg-surface" />
          </View>
        )}

        {step.at === 'qr' && (
          <View className="items-center rounded-xl bg-surface p-5">
            <Icon name="qr-code" size={32} />
            <Text className="mt-3 text-center text-[17px] font-semibold text-ink">Add {step.payee}’s payment QR</Text>
            <Text className="mt-1 text-center text-sm text-muted">
              {step.payee} paid, so the others pay them. Add a photo of their QR and it shows on the link
            </Text>
            <View className="mt-4 w-full gap-2">
              <Button icon="image" title="Upload QR" pending={busy === 'upload' && 'Uploading…'} onPress={() => uploadQr(step.payee, step.left)} />
              <Button variant="secondary" title="Share without it" onPress={() => next(step.left)} />
            </View>
          </View>
        )}

        {step.at === 'ready' && (
          <>
            <View className="rounded-xl bg-surface p-4">
              <Text className="text-[14px] text-muted">Anyone with this link can see it, no account needed</Text>
              <Text selectable className="mt-2 text-[15px] text-ink" numberOfLines={1}>{step.url}</Text>
            </View>
            <Button icon="share-social" title="Share link" onPress={() => shareUrl(step.url)} />
            {Platform.OS === 'web' && <Button variant="secondary" icon="copy" title="Copy link" onPress={() => copy(step.url)} />}
            <Text className="text-center text-[14px] text-muted">It shows who had what, who owes what, the receipts and the QR of whoever paid. It updates when expenses change</Text>
            <Button variant="secondary" title="Stop sharing" pending={busy === 'stop' && 'Turning off…'} onPress={stop} />
          </>
        )}

        {step.at === 'error' && <Banner ok={false} text={step.text} />}

        {step.at === 'local' && (
          <>
            <Text className="text-sm text-muted">This is demo data, so there’s no public link. Open the page your friends would see, or share who pays whom as text</Text>
            <Button icon="link" title="See the link page" onPress={() => { onClose(); router.push(`/b/${demoShareToken(kind, subjectId)}`); }} />
            <Button variant="secondary" icon="share-social" title="Share as text" onPress={shareText} />
          </>
        )}
        {msg && <Banner ok={msg.ok} text={msg.text} />}
      </View>
    </Sheet>
  );
}
