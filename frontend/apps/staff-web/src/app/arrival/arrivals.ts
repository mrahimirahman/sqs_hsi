import { QueueEntryView } from '@hqs/api';

/** Statuses that still belong on "Today's arrivals" (cancelled and transferred tickets left this station). */
const HIDDEN = new Set(['CANCELLED', 'TRANSFERRED']);

function time(iso: string | null | undefined): number {
  if (!iso) return Number.NaN;
  return new Date(iso).getTime();
}

/**
 * Rows of "Today's arrivals" (SCR-21): the station's live entries plus the ones completed while the screen was open,
 * one row per entry. Arrived first, latest arrival on top; then the not-yet-arrived by appointment time (no
 * appointment last), ticket as the tie-break so the order is stable.
 */
export function arrivalRows(entries: readonly QueueEntryView[], done: readonly QueueEntryView[] = []): QueueEntryView[] {
  const seen = new Set<string>();
  const rows: QueueEntryView[] = [];
  for (const e of [...entries, ...done]) {
    if (seen.has(e.entry_id) || HIDDEN.has(e.status)) continue;
    seen.add(e.entry_id);
    rows.push(e);
  }
  return rows.sort(compareArrivals);
}

export function compareArrivals(a: QueueEntryView, b: QueueEntryView): number {
  const aa = time(a.arrived_at);
  const ba = time(b.arrived_at);
  const aArrived = !Number.isNaN(aa);
  const bArrived = !Number.isNaN(ba);
  if (aArrived !== bArrived) return aArrived ? -1 : 1;
  if (aArrived && aa !== ba) return ba - aa;
  if (!aArrived) {
    const ap = time(a.appointment_at);
    const bp = time(b.appointment_at);
    const aHas = !Number.isNaN(ap);
    const bHas = !Number.isNaN(bp);
    if (aHas !== bHas) return aHas ? -1 : 1;
    if (aHas && ap !== bp) return ap - bp;
  }
  return a.ticket.localeCompare(b.ticket);
}

/** "Tiba" / "Belum tiba" tallies of the rows. */
export function arrivalCounts(rows: readonly QueueEntryView[]): { arrived: number; pending: number } {
  const arrived = rows.filter((e) => !!e.arrived_at).length;
  return { arrived, pending: rows.length - arrived };
}
