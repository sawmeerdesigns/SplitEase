import { useStore } from '@/store';
import { friendShare, groupShare, sharePayees, type BalanceShare } from '@/core/sharing/balanceShare';
import { db, check } from './db';
import { PHOTO_LINK_SECONDS, qrImageUrl } from './storage.repo';

export type ShareKind = 'group' | 'friend';
/** A payee's payment QR as the public page shows it. */
export interface SharedQr { provider: string; name: string; image: string }
/** Payment QRs on a link, by the payee's display name (the people who paid, whom the others pay). */
export type SharedQrs = Record<string, SharedQr>;
/** receipts_until: anyone with the link sees its receipts until then; after it, only its own people, signed in. */
export type PublicBalanceShare = BalanceShare & { qr: SharedQrs | null; updated_at: string; receipts_until?: string };

const MAX_QR = 500_000; // one QR as a data: URI; the column holds 1.5 MB in all
const MAX_ALL = 1_450_000;

/** The summary from what's on this device right now (null if the group or friend is gone). */
function build(kind: ShareKind, subjectId: string, receipts?: string[]): BalanceShare | null {
  const s = useStore.getState();
  const me = s.session?.userId;
  if (!me) return null;
  const d = { expenses: s.expenses, settlements: s.settlements };
  if (kind === 'group') {
    const g = s.groups.find((x) => x.id === subjectId);
    return g ? groupShare(d, g, s.users, me, receipts) : null;
  }
  return s.users.some((u) => u.id === subjectId) ? friendShare(d, s.groups, s.users, me, subjectId, s.defaultCurrency, receipts) : null;
}

async function toDataUri(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the QR image'));
    r.readAsDataURL(blob);
  });
}

const nameOf = (id: string) => useStore.getState().users.find((u) => u.id === id)?.name ?? 'Someone';

/** Who gets paid on this link (ids), and which of them have a payment QR on their profile. */
export function linkPayees(kind: ShareKind, subjectId: string): { id: string; name: string; hasProfileQr: boolean }[] {
  const s = useStore.getState();
  const me = s.session?.userId;
  if (!me) return [];
  return sharePayees({ expenses: s.expenses, settlements: s.settlements }, s.groups, me, kind, subjectId, s.defaultCurrency)
    .map((id) => ({ id, name: nameOf(id), hasProfileQr: !!s.paymentProfiles.find((p) => p.userId === id)?.qrUri }));
}

/**
 * Each payee's QR, copied into the link (the bucket is private, so the public page can't read it there):
 * from their profile when they have one, else one the sharer uploaded for this link earlier.
 */
async function payeeQrs(kind: ShareKind, subjectId: string, kept: SharedQrs): Promise<SharedQrs> {
  const s = useStore.getState();
  const out: SharedQrs = {};
  for (const payee of linkPayees(kind, subjectId)) {
    const p = s.paymentProfiles.find((x) => x.userId === payee.id);
    const image = p?.qrUri ? await qrImageUrl(p.qrUri).then(toDataUri).catch(() => null) : null;
    if (image && image.length <= MAX_QR) out[payee.name] = { provider: p!.providerName, name: p!.accountDisplayName, image };
    else if (kept[payee.name]) out[payee.name] = kept[payee.name];
  }
  return out;
}

async function row(kind: ShareKind, subjectId: string) {
  const rows = check(await db().from('balance_shares').select('token, qr').eq('kind', kind).eq('subject_id', subjectId)) as { token: string; qr: SharedQrs | null }[];
  return rows[0] ?? null;
}

/** QRs the sharer uploaded on this link (by payee name), so the sheet knows who still needs one. */
export async function linkQrNames(kind: ShareKind, subjectId: string): Promise<string[]> {
  return Object.keys((await row(kind, subjectId))?.qr ?? {});
}

/** Your live link for this group or friend, if you have one. */
export async function findBalanceShare(kind: ShareKind, subjectId: string): Promise<string | null> {
  return (await row(kind, subjectId))?.token ?? null;
}

/**
 * Creates (or refreshes) your link and returns its token. Cloud accounts only. `upload` adds a QR the sharer
 * picked for a payee who has none on their profile (a data: URI); it stays on this link only.
 */
export async function shareBalance(kind: ShareKind, subjectId: string, upload?: { payee: string; image: string }): Promise<string> {
  const receipts: string[] = [];
  const payload = build(kind, subjectId, receipts);
  if (!payload) throw new Error('Nothing to share yet');
  if (upload && upload.image.length > MAX_QR) throw new Error('That image is too large. Try a screenshot of just the QR');
  const existing = await row(kind, subjectId);
  const kept = { ...(existing?.qr ?? {}), ...(upload ? { [upload.payee]: { provider: '', name: upload.payee, image: upload.image } } : {}) };
  const qr = await payeeQrs(kind, subjectId, kept);
  if (JSON.stringify(qr).length > MAX_ALL) throw new Error('Too many large QR images on one link. Try smaller screenshots');
  if (existing) {
    check(await db().from('balance_shares').update({ payload, qr, updated_at: new Date().toISOString() }).eq('token', existing.token));
    pushed.set(existing.token, JSON.stringify(payload));
    tokens.set(`${kind}:${subjectId}`, existing.token);
    await copyReceipts(existing.token, receipts);
    // Sharing again opens the receipts to the link for another 2 hours (the server fixes the length)
    check(await db().rpc('open_balance_share_receipts', { p_token: existing.token }));
    return existing.token;
  }
  const created = check(await db().from('balance_shares').insert({ kind, subject_id: subjectId, payload, qr }).select('token').single()) as { token: string };
  pushed.set(created.token, JSON.stringify(payload));
  tokens.set(`${kind}:${subjectId}`, created.token);
  await copyReceipts(created.token, receipts);
  return created.token;
}

/** Stop sharing: the link shows "turned off" from now on. */
export async function stopBalanceShare(kind: ShareKind, subjectId: string): Promise<void> {
  // the copies first: only the link's sharer may delete them, and that's checked against the row
  const token = (await row(kind, subjectId))?.token;
  const files = token ? (await db().storage.from(SHARED).list(token)).data ?? [] : [];
  if (files.length) check(await db().storage.from(SHARED).remove(files.map((f) => `${token}/${f.name}`)));
  if (token) copied.delete(token);
  check(await db().from('balance_shares').delete().eq('kind', kind).eq('subject_id', subjectId));
  tokens.delete(`${kind}:${subjectId}`);
}

/** Every link I share, stopped with its receipt copies (deleting my account). */
export async function stopAllBalanceShares(): Promise<void> {
  const { data } = await db().from('balance_shares').select('kind, subject_id');
  for (const r of (data ?? []) as { kind: ShareKind; subject_id: string }[]) await stopBalanceShare(r.kind, r.subject_id);
}

// A link's address never changes once made, so the sheet can show it at once and refresh what it says behind.
// ponytail: kept for this session only; persist it in the store if reopening after a restart must be instant too
const tokens = new Map<string, string>();
export const knownShareToken = (kind: ShareKind, subjectId: string) => tokens.get(`${kind}:${subjectId}`);

// What each link last published from this device, so an unchanged summary isn't written again.
const pushed = new Map<string, string>();

/** After a sync: republish every live link whose numbers changed, so the page keeps up with the app. */
export async function refreshBalanceShares(): Promise<void> {
  const rows = check(await db().from('balance_shares').select('token, kind, subject_id')) as { token: string; kind: ShareKind; subject_id: string }[];
  for (const r of rows) {
    const receipts: string[] = [];
    const payload = build(r.kind, r.subject_id, receipts);
    const json = payload && JSON.stringify(payload);
    if (!payload || pushed.get(r.token) === json) continue;
    check(await db().from('balance_shares').update({ payload, updated_at: new Date().toISOString() }).eq('token', r.token));
    pushed.set(r.token, json!);
    await copyReceipts(r.token, receipts);
  }
}

// Receipt photos on a link: copies in shared-receipts/<token>/<n>.jpg, readable by anyone with the link while
// it's live. The originals' bucket is private and their paths carry ids, so the page never sees those.
const SHARED = 'shared-receipts';
// ponytail: what each link holds, for this session only; after a restart a changed link copies its photos again
const copied = new Map<string, string[]>();

/** Copy the receipts the link numbers (storage: uris, in order) that it doesn't hold yet; drop the extras. A photo that won't copy is left out. */
async function copyReceipts(token: string, receipts: string[]): Promise<void> {
  const had = copied.get(token) ?? [];
  const now: string[] = [];
  for (const [k, uri] of receipts.entries()) {
    if (had[k] === uri) { now[k] = uri; continue; }
    const { data } = await db().storage.from('receipts').download(uri.slice(8));
    const up = data && (await db().storage.from(SHARED).upload(`${token}/${k}.jpg`, data, { upsert: true, contentType: data.type || 'image/jpeg' }));
    if (up && !up.error) now[k] = uri;
  }
  const extra = had.map((_, k) => k).filter((k) => k >= receipts.length).map((k) => `${token}/${k}.jpg`);
  if (extra.length) await db().storage.from(SHARED).remove(extra);
  copied.set(token, now);
}

/**
 * The page's receipt photos (index → short-lived URL, '' when this visitor may not see it). While the link's
 * 2 hours are open, a URL never outlives them; after that, signed-in group members get the usual hour.
 */
export async function sharedReceiptUrls(token: string, count: number, until?: string): Promise<string[]> {
  if (!count || token.startsWith(DEMO_PREFIX)) return [];
  const left = until ? Math.floor((Date.parse(until) - Date.now()) / 1000) : 0;
  const seconds = left > 0 ? Math.max(60, Math.min(PHOTO_LINK_SECONDS, left)) : PHOTO_LINK_SECONDS;
  const { data } = await db().storage.from(SHARED).createSignedUrls(Array.from({ length: count }, (_, k) => `${token}/${k}.jpg`), seconds);
  return (data ?? []).map((x) => (x.error ? '' : x.signedUrl ?? ''));
}

/** Anyone, signed in or not: one link by its token, or null (wrong token, or sharing was stopped). */
export async function fetchBalanceShare(token: string): Promise<PublicBalanceShare | null> {
  if (token.startsWith(DEMO_PREFIX)) return demoBalanceShare(token);
  return check(await db().rpc('get_balance_share', { p_token: token })) as PublicBalanceShare | null;
}

// The demo workspace never reaches the server, so its "link" is built on this device: same page, demo numbers.
const DEMO_PREFIX = 'demo~';
export const demoShareToken = (kind: ShareKind, subjectId: string) => `${DEMO_PREFIX}${kind}~${subjectId}`;
function demoBalanceShare(token: string): PublicBalanceShare | null {
  const [, kind, subjectId] = token.split('~') as [string, ShareKind, string];
  const payload = useStore.getState().session?.mode === 'demo' ? build(kind, subjectId) : null;
  if (!payload) return null;
  const qr: SharedQrs = {};
  for (const payee of linkPayees(kind, subjectId)) {
    const p = useStore.getState().paymentProfiles.find((x) => x.userId === payee.id);
    if (p?.qrUri?.startsWith('data:')) qr[payee.name] = { provider: p.providerName, name: p.accountDisplayName, image: p.qrUri };
  }
  return { ...payload, qr, updated_at: new Date().toISOString(), receipts_until: new Date(Date.now() + 7200_000).toISOString() };
}
