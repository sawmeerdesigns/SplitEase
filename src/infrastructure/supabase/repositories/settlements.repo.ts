import { useStore } from '@/store';
import { db, check, notAPhoto, photoUpload } from './db';

/**
 * Cloud: save my payment details. qr: a new local image uri to upload (replaces the old one at the same
 * path), 'keep' the current one, or 'remove' it. Only after the server accepts does the device update.
 */
export async function savePaymentProfileRemote(me: string, providerName: string, accountDisplayName: string, qr: string | 'keep' | 'remove') {
  const current = useStore.getState().paymentProfiles.find((p) => p.userId === me);
  let path: string | null = current?.qrUri?.startsWith('storage:') ? current.qrUri.slice(8) : null;
  if (qr === 'remove' && path) {
    check(await db().storage.from('payment-qr').remove([path]));
    path = null;
  } else if (qr !== 'keep' && qr !== 'remove') {
    path = `${me}/qr.jpg`;
    const blob = await (await fetch(qr)).blob();
    const opts = await photoUpload(blob);
    if (!opts) throw notAPhoto();
    check(await db().storage.from('payment-qr').upload(path, blob, opts));
  }
  check(await db().from('payment_profiles').upsert(
    { user_id: me, provider_name: providerName, account_display_name: accountDisplayName, qr_path: path },
    { onConflict: 'user_id' },
  ));
  useStore.getState().setPaymentProfile(me, { userId: me, providerName, accountDisplayName, qrUri: path && `storage:${path}` });
}

export async function deletePaymentProfileRemote(me: string) {
  const current = useStore.getState().paymentProfiles.find((p) => p.userId === me);
  if (current?.qrUri?.startsWith('storage:')) check(await db().storage.from('payment-qr').remove([current.qrUri.slice(8)]));
  check(await db().from('payment_profiles').delete().eq('user_id', me));
  useStore.getState().setPaymentProfile(me, null);
}
