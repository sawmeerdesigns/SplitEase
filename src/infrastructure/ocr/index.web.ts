import type { OcrResult } from './index';
export type { OcrResult } from './index';

/**
 * Web: tesseract.js (open source, runs in the browser, no key). On first use it downloads its engine
 * and English language data from the jsDelivr CDN, so the first scan needs a connection.
 */
export async function recognizeText(uri: string): Promise<OcrResult> {
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng');
    try {
      const { data } = await worker.recognize(uri);
      return { ok: true, lines: String(data.text ?? '').split('\n') };
    } finally {
      await worker.terminate();
    }
  } catch (e) {
    return { ok: false, reason: `Couldn’t read the photo in the browser (${e instanceof Error ? e.message : 'unknown error'}). Check your connection, or enter the items by hand.` };
  }
}
