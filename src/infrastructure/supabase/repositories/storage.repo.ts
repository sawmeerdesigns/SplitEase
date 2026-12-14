import type { Expense } from '@/core/types';
import { db, check, notAPhoto, photoUpload } from './db';

/** The picked file's bytes, or null when the local file is gone (purged cache, reloaded blob: URL). */
const localBlob = (uri: string): Promise<Blob | null> => fetch(uri).then((r) => r.blob()).catch(() => null);

export async function uploadReceipt(me: string, e: Expense): Promise<string | null> {
  const uri = e.receiptUri;
  if (!uri || uri.startsWith('storage:')) return uri;
  const path = `${me}/${e.id}.jpg`;
  const blob = await localBlob(uri);
  const opts = blob && await photoUpload(blob);
  if (!opts) return null; // save the expense without it
  check(await db().storage.from('receipts').upload(path, blob, opts));
  return `storage:${path}`;
}

export async function receiptUrl(uri: string): Promise<string> {
  if (/^https?:/i.test(uri)) return ''; // only our own storage or this device's files, never a URL someone typed in
  if (!uri.startsWith('storage:')) return uri;
  const { data } = await db().storage.from('receipts').createSignedUrl(uri.slice(8), PHOTO_LINK_SECONDS);
  return data?.signedUrl ?? '';
}

/** Displayable URL for a stored QR (short-lived signed URL; the bucket is private). */
export async function qrImageUrl(qrUri: string): Promise<string> {
  if (!qrUri.startsWith('storage:')) return qrUri;
  const { data, error } = await db().storage.from('payment-qr').createSignedUrl(qrUri.slice(8), 600);
  if (error || !data?.signedUrl) throw error ?? new Error('Could not load the QR image');
  return data.signedUrl;
}

/** Every photo link the app makes (all buckets are private) stops working after an hour. */
export const PHOTO_LINK_SECONDS = 3600;

/** Signed URLs for pictures in a private bucket (avatars, group-photos). One request; re-signed on every pull (sync.ts pulls at least every 45 min). */
export async function signUrls(bucket: 'avatars' | 'group-photos', paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await db().storage.from(bucket).createSignedUrls(paths, PHOTO_LINK_SECONDS);
  return Object.fromEntries((data ?? []).flatMap((x) => (x.signedUrl && x.path ? [[x.path, x.signedUrl]] : [])));
}

/**
 * Push a group's photo after the group row and its members (the bucket lets members only):
 * null = removed on this device; a local file / data: uri = picked here, upload it; a signed URL is already on the server.
 */
export async function pushGroupPhoto(groupId: string, photo: string | null | undefined) {
  const path = `${groupId}/photo.jpg`;
  if (photo === null) {
    check(await db().storage.from('group-photos').remove([path]));
    return;
  }
  if (!photo || /^https?:/i.test(photo)) return;
  const blob = await localBlob(photo);
  if (!blob) return; // keep whatever the server has
  const opts = await photoUpload(blob);
  if (!opts) throw notAPhoto();
  check(await db().storage.from('group-photos').upload(path, blob, opts));
  check(await db().from('groups').update({ photo_path: path }).eq('id', groupId));
}
