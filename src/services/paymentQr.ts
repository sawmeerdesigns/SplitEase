// Save / share a payment QR image. Deliberately knows nothing about the app state: it gets a uri and a
// file name and returns what happened, so viewing, saving or sharing a QR can never touch a payment.
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { parseImageDataUri } from '@/core/payment-qr/paymentQr';

/** A local file for the image: file:// passes through, data: URIs are written out, https is downloaded. */
async function toLocalFile(uri: string, fileName: string): Promise<string> {
  if (uri.startsWith('file:')) return uri;
  const file = new File(Paths.cache, fileName);
  const data = parseImageDataUri(uri);
  if (data) {
    if (file.exists) file.delete();
    file.create();
    file.write(data.base64, { encoding: 'base64' });
    return file.uri;
  }
  if (uri.startsWith('https://') || uri.startsWith('http://')) return (await File.downloadFileAsync(uri, file, { idempotent: true })).uri;
  throw new Error('This QR image is not available');
}

const webBlob = async (uri: string) => (await fetch(uri)).blob();

function webDownload(blob: Blob, fileName: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** 'saved' to the photo library (web: downloaded), or 'denied' when photo access was refused. */
export async function saveQrToDevice(uri: string, fileName: string): Promise<'saved' | 'denied'> {
  if (Platform.OS === 'web') {
    webDownload(await webBlob(uri), fileName);
    return 'saved';
  }
  const { granted } = await requestPermissionsAsync(true); // write-only: we never read the library
  if (!granted) return 'denied';
  await Asset.create(await toLocalFile(uri, fileName));
  return 'saved';
}

/** Native share sheet. Web: Web Share with the image file when supported, otherwise a download. */
export async function shareQr(uri: string, fileName: string): Promise<'shared' | 'downloaded'> {
  return shareImage(uri, fileName, 'Payment QR');
}

/** Any image (also the expense summary card): same save path as the QR. */
export const saveImageToDevice = saveQrToDevice;

export async function shareImage(uri: string, fileName: string, title: string): Promise<'shared' | 'downloaded'> {
  if (Platform.OS === 'web') {
    const blob = await webBlob(uri);
    const file = new globalThis.File([blob], fileName, { type: blob.type || 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
      } catch (e: any) {
        if (e?.name !== 'AbortError') throw e; // closing the share sheet is not an error
      }
      return 'shared';
    }
    webDownload(blob, fileName);
    return 'downloaded';
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(await toLocalFile(uri, fileName), fileName.endsWith('.png') ? { mimeType: 'image/png', dialogTitle: title, UTI: 'public.png' } : { mimeType: 'image/jpeg', dialogTitle: title, UTI: 'public.jpeg' });
  return 'shared';
}
