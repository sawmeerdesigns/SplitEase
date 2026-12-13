import { useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, Share, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '@/store';
import { WEB_URL } from '@/config/env';
import { formatMoney } from '@/core/money/currency';
import { balanceShareText, friendShare, groupShare } from '@/core/sharing/balanceShare';
import { linkPayees, linkQrNames, shareBalance, stopBalanceShare, type ShareKind } from '@/infrastructure/supabase/repositories/balanceShare.repo';
import { Text } from '@/shared/components/Text';
import { Icon } from '@/shared/components/icons';
import { Banner, Button, IconButton, confirm } from '@/shared/components/ui';

const base = WEB_URL ?? (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined);

/** "Share" on a group or a friend: opens the sheet below. */
export function ShareBalanceButton({ kind, subjectId }: { kind: ShareKind; subjectId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button small variant="secondary" icon="share-social" title="Share balances" onPress={() => setOpen(true)} />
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
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const cloud = useStore((s) => s.session?.mode === 'cloud');
  const [step, setStep] = useState<Step>(() => !cloud ? { at: 'local' }
    : !base ? { at: 'error', text: 'Links need the web app’s address (EXPO_PUBLIC_WEB_URL) in this build' } : { at: 'loading' });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const publish = async (upload?: { payee: string; image: string }) => {
    try {
      const token = await shareBalance(kind, subjectId, upload);
      return `${base}/b/${token}`;
    } catch (e: any) {
      setStep({ at: 'error', text: e?.message ?? 'Couldn’t create the link. Check you’re online and try again' });
      return null;
    }
  };
  const next = async (left: string[]) => {
    if (left.length) return setStep({ at: 'qr', payee: left[0], left: left.slice(1) });
    const url = await publish();
    if (url) setStep({ at: 'ready', url });
  };

  useEffect(() => {
    if (step.at !== 'loading') return;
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
    setBusy('upload');
    const url = await publish({ payee, image: `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}` });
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
    await navigator.clipboard.writeText(url).then(() => setMsg({ ok: true, text: 'Link copied' }), () => setMsg({ ok: true, text: url }));
  };
  const stop = async () => {
    if (!(await confirm('Stop sharing?', 'The link stops working for everyone who has it.'))) return;
    setBusy('stop');
    try {
      await stopBalanceShare(kind, subjectId);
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
    <Modal visible transparent={Platform.OS === 'web'} animationType={reducedMotion ? 'fade' : 'slide'} presentationStyle={Platform.OS === 'web' ? undefined : 'pageSheet'} onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-canvas web:bg-black/60 web:p-4">
        <View className="w-full flex-1 bg-canvas web:max-h-[640px] web:max-w-[480px] web:flex-none web:rounded-2xl" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
          <View className="h-14 flex-row items-center px-2">
            <Text className="ml-2 flex-1 text-[20px] font-semibold text-ink" numberOfLines={1}>Share balances</Text>
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView contentContainerClassName="gap-3 px-4 pb-4">
            {step.at === 'loading' && <Text className="py-8 text-center text-sm text-muted">Making the link…</Text>}

            {step.at === 'qr' && (
              <View className="items-center rounded-2xl bg-surface p-5">
                <Icon name="qr-code" size={32} />
                <Text className="mt-3 text-center text-[17px] font-semibold text-ink">Add {step.payee}’s payment QR</Text>
                <Text className="mt-1 text-center text-sm text-muted">
                  {step.payee} paid, so others will pay them. They haven’t added a QR to their profile yet. Upload a picture of it and it shows on this link
                </Text>
                <View className="mt-4 w-full gap-2">
                  <Button icon="image" title="Upload QR" pending={busy === 'upload' && 'Uploading…'} onPress={() => uploadQr(step.payee, step.left)} />
                  <Button variant="secondary" title="Share without it" onPress={() => next(step.left)} />
                </View>
              </View>
            )}

            {step.at === 'ready' && (
              <>
                <View className="rounded-2xl bg-surface p-4">
                  <Text className="text-[13px] text-muted">Anyone with this link can see it, no account needed</Text>
                  <Text selectable className="mt-2 text-[15px] text-ink" numberOfLines={2}>{step.url}</Text>
                </View>
                <Button icon="share-social" title="Share link" onPress={() => shareUrl(step.url)} />
                {Platform.OS === 'web' && <Button variant="secondary" icon="copy" title="Copy link" onPress={() => copy(step.url)} />}
                <Text className="text-center text-xs text-muted">It shows who had what, who owes what, and the QR of whoever paid. It updates when expenses change</Text>
                <Button variant="secondary" title="Stop sharing" pending={busy === 'stop' && 'Turning off…'} onPress={stop} />
              </>
            )}

            {step.at === 'error' && <Banner ok={false} text={step.text} />}

            {step.at === 'local' && (
              <>
                <Text className="text-sm text-muted">Links need a fracX account. You can still share who pays whom as text</Text>
                <Button icon="share-social" title="Share as text" onPress={shareText} />
              </>
            )}
            {msg && <Banner ok={msg.ok} text={msg.text} />}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
