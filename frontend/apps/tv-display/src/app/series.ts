import { StationRef } from '@hqs/api';

/** The parts of a call the series grouping reads (a subset of `TvCall`). */
export interface SeriesCallLike {
  ticket: string;
  station_id: string;
  service_point_label?: string;
  series?: string | null;
  series_name?: Record<string, string> | null;
  counters?: Record<string, string> | null;
  at?: string;
}

/** What the TV has learned about one series: its BM/EN name and counters text (REQ-38). */
export interface SeriesInfo {
  name?: Record<string, string> | null;
  counters?: Record<string, string> | null;
}

/** One series column on a registration TV ("Pangkal 3 · Kaunter 8–10"). */
export interface SeriesColumn<C extends SeriesCallLike = SeriesCallLike> {
  /** `station:code`, unique across the screen. */
  key: string;
  station: StationRef;
  /** Series letter ("A"), '' when neither the payload nor the ticket says. */
  code: string;
  name: Record<string, string> | null;
  counters: Record<string, string> | null;
  /** Newest first. */
  nowCalling: C[];
  /** Newest first, at most `max`. */
  recent: C[];
}

/**
 * Series code of a call: the `series` field the server sends, else the ticket's leading letter
 * ("C0004" -> "C"). The letter names a counter group at the issuing location, never a priority.
 */
export function seriesCodeOf(call: Pick<SeriesCallLike, 'ticket' | 'series'>): string {
  const sent = (call.series ?? '').trim().toUpperCase();
  if (sent) return sent;
  return /^[A-Za-z]/.exec(call.ticket ?? '')?.[0]?.toUpperCase() ?? '';
}

const COUNTER_LABEL = /^(?:counter|kaunter)\b/i;

/**
 * Whether a station's TV columns split by series: a registration station (its counters are
 * partitioned by series, REQ-38). When the snapshot did not say the station type, calls to
 * counters that carry a series name are taken as the same signal. Clinics keep one column even
 * though their tickets also carry the series they were issued under.
 */
export function isSeriesStation(station: StationRef, calls: readonly SeriesCallLike[]): boolean {
  if (station.type) return station.type === 'REGISTRATION';
  return calls.some(
    (c) => c.station_id === station.id && !!c.series_name && COUNTER_LABEL.test((c.service_point_label ?? '').trim()),
  );
}

/** Learn series names and counters from calls, keyed by station then series code. */
export function learnSeries(
  catalog: Record<string, Record<string, SeriesInfo>>,
  calls: readonly SeriesCallLike[],
): Record<string, Record<string, SeriesInfo>> {
  let next = catalog;
  for (const call of calls) {
    const code = seriesCodeOf(call);
    if (!call.station_id || !code) continue;
    const known = next[call.station_id]?.[code];
    const name = call.series_name ?? known?.name ?? null;
    const counters = call.counters ?? known?.counters ?? null;
    if (known && known.name === name && known.counters === counters) continue;
    next = { ...next, [call.station_id]: { ...next[call.station_id], [code]: { name, counters } } };
  }
  return next;
}

function time(call: SeriesCallLike): number {
  const t = call.at ? Date.parse(call.at) : NaN;
  return Number.isNaN(t) ? 0 : t;
}

function newestFirst<C extends SeriesCallLike>(list: C[]): C[] {
  return [...list].sort((a, b) => time(b) - time(a));
}

/**
 * The columns of one series station: every series seen in its calls or learned earlier, in code
 * order (A, B, C …), each with its calls newest first and at most `max` recent ones.
 */
export function seriesColumns<C extends SeriesCallLike>(
  station: StationRef,
  nowCalling: readonly C[],
  recent: readonly C[],
  known: Record<string, SeriesInfo> = {},
  max = 3,
): SeriesColumn<C>[] {
  const mine = (c: C) => c.station_id === station.id;
  const now = nowCalling.filter(mine);
  const past = recent.filter(mine);
  const codes = new Set(Object.keys(known));
  for (const c of [...now, ...past]) codes.add(seriesCodeOf(c));
  return [...codes]
    .sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map((code) => {
      const inSeries = (c: C) => seriesCodeOf(c) === code;
      const calls = [...now, ...past].filter(inSeries);
      return {
        key: `${station.id}:${code}`,
        station,
        code,
        name: calls.find((c) => c.series_name)?.series_name ?? known[code]?.name ?? null,
        counters: calls.find((c) => c.counters)?.counters ?? known[code]?.counters ?? null,
        nowCalling: newestFirst(now.filter(inSeries)),
        recent: newestFirst(past.filter(inSeries)).slice(0, max),
      };
    });
}
