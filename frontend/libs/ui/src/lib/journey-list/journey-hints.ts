/**
 * Translation key for the hint under a journey step, or null for none. The backend sends
 * `go_now`, `next` or `after_doctor`; the last upcoming step reads "last" instead of "next".
 * Apps translate the key with `@hqs/i18n` (keys live in COMMON_TRANSLATIONS).
 */
export function journeyHintKey(
  step: { status: string; hint?: string | null },
  isLast: boolean,
): string | null {
  if (step.status === 'DONE' || step.status === 'SKIPPED' || step.status === 'CANCELLED') {
    return null;
  }
  const hint = step.hint ?? (step.status === 'ACTIVE' ? 'go_now' : 'next');
  if (hint === 'next' && isLast) return 'journey.hint.last';
  return `journey.hint.${hint}`;
}
