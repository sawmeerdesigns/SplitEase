import { supabase } from '../client';
import { imageType } from '@/core/files/imageType';

export const db = () => {
  if (!supabase) throw new Error('Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env');
  return supabase;
};
export const check = <T,>({ data, error }: { data: T; error: unknown }) => {
  if (error) throw error;
  return data;
};

/** A refusal like the server's own (415), so sync reports it once instead of retrying. */
export const notAPhoto = () => Object.assign(new Error('That file isn’t a photo. Use a JPEG, PNG, WebP or HEIC image'), { status: 415 });

/**
 * Upload options for a picked photo, typed by its first bytes rather than its name. Null when it isn't an image
 * the buckets accept. A Blob that can't be read here (some phones) keeps its own type; the bucket's allowlist still applies.
 */
export async function photoUpload(blob: Blob): Promise<{ upsert: true; contentType: string } | null> {
  const head = await Promise.resolve().then(() => blob.slice(0, 12).arrayBuffer()).then((b) => new Uint8Array(b), () => null);
  const type = head ? imageType(head) : blob.type || 'image/jpeg';
  return type ? { upsert: true, contentType: type } : null;
}
