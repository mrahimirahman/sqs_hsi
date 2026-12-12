import { QueueEntryView } from '@hqs/api';

type Translate = (key: string, params?: Record<string, string | number | null | undefined>) => string;

/**
 * The ticket series (BM "pangkal", docs/spec/02 §8) as the backend sends it. The letter names a
 * counter group at the issuing location, not a priority level, so it is never derived from the
 * ticket text.
 */
export function seriesCode(entry: Pick<QueueEntryView, 'series'>): string {
  return entry.series ?? '';
}

/**
 * Badge colour of a series (SQS HSI design): A teal, B indigo, C gold; any other code uses teal.
 * Pair with `hqs-series hqs-series--<tone>`.
 */
export function seriesTone(code: string | null | undefined): 'a' | 'b' | 'c' {
  const letter = (code ?? '').charAt(0).toUpperCase();
  return letter === 'B' ? 'b' : letter === 'C' ? 'c' : 'a';
}

/** Chip tone of the category cell: urgent flag first, then any non-standard priority category. */
export function categoryTone(entry: Pick<QueueEntryView, 'category' | 'urgent'>): 'urgent' | 'priority' | 'standard' {
  if (entry.urgent || entry.category === 'URGENT') return 'urgent';
  if (entry.category && entry.category !== 'STANDARD') return 'priority';
  return 'standard';
}

/** Translated label of a priority category code; unknown (configured) codes show the code itself. */
export function categoryLabel(t: Translate, code: string | null | undefined): string {
  const category = code || 'STANDARD';
  const key = `staff.category.${category}`;
  const text = t(key);
  return text === key ? category : text;
}

/** Category label of an entry; urgency is a flag on the visit and wins over the category. */
export function entryCategoryLabel(t: Translate, entry: Pick<QueueEntryView, 'category' | 'urgent'>): string {
  return categoryLabel(t, entry.urgent ? 'URGENT' : entry.category);
}

/** "Nur A***" for patient-facing data, the full name for staff views; MRN is the fallback. */
export function patientName(entry: Pick<QueueEntryView, 'patient'>): string {
  const p = entry.patient;
  return p?.name || p?.masked_name || p?.mrn || '';
}

/** Hospitals read "Room 3" from the entry; fall back to the id when a label is missing. */
export function servicePointLabel(
  sp: { id?: string; label?: string } | null | undefined,
  fallback = '',
): string {
  return sp?.label || sp?.id || fallback;
}

export function isActive(status: string | undefined): boolean {
  return status === 'CALLED' || status === 'SERVING';
}

export function isMissed(status: string | undefined): boolean {
  return status === 'SKIPPED' || status === 'NO_SHOW';
}
