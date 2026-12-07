import type { Recurrence } from '../types/index.ts';

/**
 * Next occurrence after `iso`. Monthly keeps the template's day, clamped to short months
 * (Jan 31 -> Feb 28 -> Mar 31). UTC maths, so every device (any time zone) gets the same dates/ids.
 */
export function nextOccurrence(iso: string, r: Recurrence, anchorDay: number): string {
  const d = new Date(iso);
  if (r === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else {
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    d.setUTCFullYear(y, m, Math.min(anchorDay, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()));
  }
  return d.toISOString();
}

export const anchorDayOf = (iso: string) => new Date(iso).getUTCDate();

/** Deterministic occurrence id (template id + date): a second device generating the same occurrence makes the same row. */
export const occurrenceId = (templateId: string, iso: string) =>
  templateId.slice(0, 24) + Math.floor(Date.parse(iso) / 1000).toString(16).padStart(12, '0').slice(-12);
