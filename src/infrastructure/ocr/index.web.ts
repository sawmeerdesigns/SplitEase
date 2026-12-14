import type { OcrResult } from './index';
export type { OcrResult } from './index';

/**
 * Web: tesseract.js (open source, runs in the browser, no key). Its worker, engine and English data are served
 * by fracX itself from /ocr (scripts/copy-ocr.mjs), so no third party sees the visit; the first scan downloads them.
 */
const OCR = { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr' };
export async function recognizeText(uri: string): Promise<OcrResult> {
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng', undefined, OCR);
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
