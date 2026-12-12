/**
 * Classes of the solid series ("Pangkal") badge for a series code: A teal, B indigo, C gold, by the code's
 * first letter; teal when the code is unknown.
 */
export function seriesBadgeClass(code: string | null | undefined): string {
  const letter = (code || '').charAt(0).toLowerCase();
  return 'hqs-series hqs-series--solid hqs-series--' + (['a', 'b', 'c'].includes(letter) ? letter : 'a');
}
