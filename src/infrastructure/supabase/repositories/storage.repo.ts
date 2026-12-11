import type { Expense } from '@/core/types';
import { db, check } from './db';

export async function uploadReceipt(me: string, e: Expense): Promise<string | null> {
  const uri = e.receiptUri;
  if (!uri || uri.startsWith('storage:')) return uri;
  const path = `${me}/${e.id}.jpg`;
  let blob: Blob;
  try {
    blob = await (await fetch(uri)).blob();
  } catch {
    return null; // local file is gone (reloaded blob: URL, purged cache): save the expense without it
  }
  check(await db().storage.from('receipts').upload(path, blob, { upsert: true, contentType: 'image/jpeg' }));
  return `storage:${path}`;
}

export async function receiptUrl(uri: string): Promise<string> {
  if (/^https?:/i.test(uri)) return ''; // only our own storage or this device's files, never a URL someone typed in
  if (!uri.startsWith('storage:')) return uri;
  const { data } = await db().storage.from('receipts').createSignedUrl(uri.slice(8), 3600);
  return data?.signedUrl ?? '';
}

/** Displayable URL for a stored QR (short-lived signed URL; the bucket is private). */
export async function qrImageUrl(qrUri: string): Promise<string> {
  if (!qrUri.startsWith('storage:')) return qrUri;
  const { data, error } = await db().storage.from('payment-qr').createSignedUrl(qrUri.slice(8), 600);
  if (error || !data?.signedUrl) throw error ?? new Error('Could not load the QR image');
  return data.signedUrl;
}

/** Signed URLs for pictures in a private bucket (avatars, group-photos). One request; refreshed on every pull. */
export async function signUrls(bucket: 'avatars' | 'group-photos', paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await db().storage.from(bucket).createSignedUrls(paths, 7 * 86400);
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
  let blob: Blob;
  try {
    blob = await (await fetch(photo)).blob();
  } catch {
    return; // local file is gone (purged cache, reloaded blob: URL): keep whatever the server has
  }
  check(await db().storage.from('group-photos').upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' }));
  check(await db().from('groups').update({ photo_path: path }).eq('id', groupId));
}
