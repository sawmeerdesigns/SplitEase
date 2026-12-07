import type { PaymentProfile, User } from '../types/index.ts';

export type QrView =
  | { kind: 'none'; title: string; message: string }
  | { kind: 'qr'; title: string; providerName: string; accountDisplayName: string; uri: string; demo: boolean; fileName: string };

/**
 * What the "View Payment QR" screen shows for a recipient. Read-only by design: it takes plain data
 * and returns plain data, so looking at, saving or sharing a QR can never touch a settlement.
 */
export function paymentQrView(profiles: readonly PaymentProfile[], users: readonly User[], recipientId: string): QrView {
  const u = users.find((x) => x.id === recipientId);
  const name = u?.name.trim() || 'This person';
  const first = name.split(' ')[0];
  if (u?.guest) {
    return { kind: 'none', title: `${name} is a guest`, message: `Guests don't have a SplitEase account, so ${first} can't add a payment QR. Pay them the usual way, then record the payment.` };
  }
  const p = profiles.find((x) => x.userId === recipientId);
  if (!p?.qrUri) {
    const how = p ? ` Their ${p.providerName} account: ${p.accountDisplayName || 'no name given'}.` : '';
    return { kind: 'none', title: 'No payment QR yet', message: `${first} hasn't uploaded a payment QR.${how} Ask them for their details, or pay in cash.` };
  }
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recipient';
  return { kind: 'qr', title: `Pay ${name}`, providerName: p.providerName, accountDisplayName: p.accountDisplayName, uri: p.qrUri, demo: !!p.demo, fileName: `splitease-payment-qr-${slug}.${parseImageDataUri(p.qrUri)?.mime === 'image/png' ? 'png' : 'jpg'}` };
}

/** Split an image data: URI into mime + base64 (for writing it to a file). Anything else -> null. */
export function parseImageDataUri(uri: string): { mime: string; base64: string } | null {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(uri);
  return m ? { mime: m[1], base64: m[2] } : null;
}
