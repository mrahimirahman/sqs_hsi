import { computed, Injectable, signal } from '@angular/core';
import {
  DisplayAnnounceEvent,
  DisplayCall,
  DisplaySnapshot,
  EntryEvent,
  HeartbeatEvent,
  QueueUpdatedEvent,
  StationRef,
} from '@hqs/api';
import { SseEvent } from '@hqs/sse';

/**
 * SSE event names the TV folds. API-D04 sends EV-02, EV-03, EV-04, EV-07, EV-08, EV-12 and
 * EV-13; EV-01, EV-05 and EV-06 are tolerated in case the hub widens the audience.
 */
export const TV_EVENTS = [
  'queue.snapshot',
  'queue.updated',
  'entry.called',
  'entry.recalled',
  'entry.serving',
  'entry.done',
  'entry.no_show',
  'entry.skipped',
  'display.announce',
  'station.status',
  'heartbeat',
] as const;

/** How many recently called tickets each station column keeps. */
export const RECENT_MAX = 3;

/**
 * A call as the TV shows it: ticket number, station and room only (INV-9). Built by copying
 * named fields, never by spreading a payload, so no patient field can leak onto the screen.
 */
export interface TvCall {
  ticket: string;
  station_id: string;
  station_name?: Record<string, string>;
  service_point_id?: string;
  service_point_label: string;
  priority?: boolean;
  /** Series name and counters text in BM and EN, when the server sends them (REQ-38). */
  series_name?: Record<string, string> | null;
  counters?: Record<string, string> | null;
  /** CALLED | SERVING while on the "now calling" list; DONE | NO_SHOW | SKIPPED once recent. */
  status?: string;
  at?: string;
}

/** One station column: now calling (newest first), the last three calls and the waiting count. */
export interface StationColumn {
  station: StationRef;
  /** `{ms, en}` names when an event carried them; the snapshot only has the BM name. */
  names: Record<string, string>;
  /** OPEN | PAUSED | CLOSED from `station.status`; undefined until one arrives. */
  status?: string;
  waiting?: number;
  nowCalling: TvCall[];
  recent: TvCall[];
}

/** EV-12 payload. */
export interface StationStatusEvent {
  station_id: string;
  status?: string;
  occupancy?: number;
  virtual_hold?: boolean;
}

/** EV-01 payload (staff shape); folded defensively. */
interface QueueSnapshotEvent {
  station_id: string;
  entries?: { ticket: string; status?: string }[];
  now_calling?: {
    ticket: string;
    status?: string;
    called_at?: string;
    at?: string;
    service_point?: { id?: string; label?: string } | null;
    service_point_label?: string;
  }[];
  counts?: { waiting?: number };
  updated_at?: string;
}

export interface Announcement extends DisplayAnnounceEvent {
  /** Monotonic number so the footer can tell two announcements of the same ticket apart. */
  seq: number;
  receivedAt: number;
}

/**
 * State of one TV: the latest snapshot with the live events folded in. Pure signals, no I/O,
 * so the folding rules are unit-testable; `App` feeds it from the stream and the poller.
 */
@Injectable()
export class TvStore {
  readonly stations = signal<StationRef[]>([]);
  readonly nowCalling = signal<TvCall[]>([]);
  readonly recent = signal<TvCall[]>([]);
  readonly waiting = signal<Record<string, number>>({});
  readonly stationStatus = signal<Record<string, string>>({});
  readonly stationNames = signal<Record<string, Record<string, string>>>({});
  readonly announcement = signal<Announcement | null>(null);
  /** Per ticket: how many call/recall events arrived; drives the flash animation. */
  readonly flashSeq = signal<Record<string, number>>({});
  readonly lastHeartbeat = signal<string | null>(null);
  readonly updatedAt = signal<string | null>(null);
  private announceCounter = 0;

  /** True once a snapshot has been applied. */
  readonly loaded = computed(() => this.updatedAt() !== null);

  readonly columns = computed<StationColumn[]>(() => {
    const stations = [...this.stations()];
    const known = new Set(stations.map((s) => s.id));
    for (const call of [...this.nowCalling(), ...this.recent()]) {
      if (call.station_id && !known.has(call.station_id)) {
        known.add(call.station_id);
        stations.push({
          id: call.station_id,
          name: call.station_name?.['ms'] ?? call.station_name?.['en'] ?? call.station_id,
        });
      }
    }
    const names = this.stationNames();
    const status = this.stationStatus();
    const waiting = this.waiting();
    return stations.map((station) => ({
      station,
      names: { ms: station.name, ...names[station.id] },
      status: status[station.id],
      waiting: waiting[station.id],
      nowCalling: byTime(this.nowCalling().filter((c) => c.station_id === station.id)),
      recent: byTime(this.recent().filter((c) => c.station_id === station.id)).slice(
        0,
        RECENT_MAX,
      ),
    }));
  });

  flashOf(ticket: string): number {
    return this.flashSeq()[ticket] ?? 0;
  }

  /** Replace the state with a snapshot (API-D05); flash counters are kept so nothing re-flashes. */
  setSnapshot(snapshot: DisplaySnapshot): void {
    this.stations.set(
      (snapshot.stations ?? []).map((s) => ({ id: s.id, name: s.name, type: s.type })),
    );
    const nowCalling = (snapshot.now_calling ?? []).map((c) => fromDisplayCall(c, 'CALLED'));
    const recent = (snapshot.recent ?? []).map((c) => fromDisplayCall(c));
    this.nowCalling.set(nowCalling);
    this.recent.set(trim(recent));
    this.rememberNames([...nowCalling, ...recent]);
    this.updatedAt.set(snapshot.updated_at ?? new Date().toISOString());
  }

  /** Fold one live event into the state. Unknown event types are ignored. */
  apply(event: SseEvent): void {
    switch (event.type) {
      case 'queue.snapshot':
        this.applyQueueSnapshot(event.data as QueueSnapshotEvent);
        break;
      case 'queue.updated': {
        const data = event.data as QueueUpdatedEvent;
        if (data?.station_id && typeof data.waiting === 'number') {
          this.setWaiting(data.station_id, data.waiting);
        }
        break;
      }
      case 'entry.called':
      case 'entry.recalled':
        this.applyCalled(event.data as EntryEvent);
        break;
      case 'entry.serving':
        this.applyServing(event.data as EntryEvent);
        break;
      case 'entry.done':
        this.applyFinished(event.data as EntryEvent, 'DONE');
        break;
      case 'entry.no_show':
        this.applyFinished(event.data as EntryEvent, 'NO_SHOW');
        break;
      case 'entry.skipped':
        this.applyFinished(event.data as EntryEvent, 'SKIPPED');
        break;
      case 'display.announce': {
        const data = event.data as DisplayAnnounceEvent;
        if (!data?.ticket) break;
        this.announcement.set({
          ticket: data.ticket,
          service_point_label: data.service_point_label ?? '',
          station_id: data.station_id,
          station_name: data.station_name,
          priority: data.priority,
          clip_ids: data.clip_ids,
          seq: ++this.announceCounter,
          receivedAt: Date.now(),
        });
        if (typeof data.priority === 'boolean') {
          const priority = data.priority;
          this.nowCalling.update((list) =>
            list.map((c) => (c.ticket === data.ticket ? { ...c, priority } : c)),
          );
        }
        const extra = data as DisplayAnnounceEvent & { series_name?: Record<string, string>; counters?: Record<string, string> };
        if (extra.series_name) {
          const series_name = extra.series_name;
          const counters = extra.counters ?? null;
          this.nowCalling.update((list) =>
            list.map((c) => (c.ticket === data.ticket ? { ...c, series_name, counters } : c)),
          );
        }
        if (data.station_id && data.station_name) {
          this.stationNames.update((names) => ({
            ...names,
            [data.station_id as string]: { ...names[data.station_id as string], ...data.station_name },
          }));
        }
        break;
      }
      case 'station.status': {
        const data = event.data as StationStatusEvent;
        if (data?.station_id && data.status) {
          this.stationStatus.update((all) => ({ ...all, [data.station_id]: data.status as string }));
        }
        break;
      }
      case 'heartbeat':
        this.lastHeartbeat.set(
          (event.data as HeartbeatEvent | null)?.at ?? new Date().toISOString(),
        );
        break;
      default:
        break;
    }
  }

  clearAnnouncement(seq: number): void {
    if (this.announcement()?.seq === seq) this.announcement.set(null);
  }

  private applyCalled(data: EntryEvent): void {
    if (!data?.ticket || !data.station_id) return;
    const fresh = fromEntryEvent(data, 'CALLED');
    const known = [...this.nowCalling(), ...this.recent()].find((c) => c.ticket === fresh.ticket);
    const call: TvCall = { ...fresh, priority: fresh.priority ?? known?.priority };
    // The room was free before this call (the backend refuses call-next on a busy service
    // point), so whatever the TV still shows there has finished: move it to the recent list.
    const displaced = this.nowCalling().filter(
      (c) => c.ticket !== call.ticket && sameRoom(c, call),
    );
    this.nowCalling.update((list) => [
      call,
      ...list.filter((c) => c.ticket !== call.ticket && !displaced.includes(c)),
    ]);
    this.recent.update((list) =>
      trim([
        ...displaced.map((c) => ({ ...c, status: 'DONE' })),
        ...list.filter((c) => c.ticket !== call.ticket),
      ]),
    );
    this.flashSeq.update((seq) => ({ ...seq, [call.ticket]: (seq[call.ticket] ?? 0) + 1 }));
    this.rememberNames([call]);
  }

  private applyServing(data: EntryEvent): void {
    if (!data?.ticket) return;
    const current = this.nowCalling().find((c) => c.ticket === data.ticket);
    if (current) {
      this.nowCalling.update((list) =>
        list.map((c) => (c.ticket === data.ticket ? { ...c, status: 'SERVING' } : c)),
      );
    } else if (data.station_id) {
      this.nowCalling.update((list) => [fromEntryEvent(data, 'SERVING'), ...list]);
    }
  }

  private applyFinished(data: EntryEvent, status: string): void {
    if (!data?.ticket) return;
    const current = this.nowCalling().find((c) => c.ticket === data.ticket);
    const finished: TvCall | undefined = current
      ? { ...current, status, at: data.at ?? current.at }
      : data.station_id
        ? fromEntryEvent(data, status)
        : undefined;
    this.nowCalling.update((list) => list.filter((c) => c.ticket !== data.ticket));
    if (finished) {
      this.recent.update((list) =>
        trim([finished, ...list.filter((c) => c.ticket !== data.ticket)]),
      );
    }
  }

  private applyQueueSnapshot(data: QueueSnapshotEvent): void {
    if (!data?.station_id) return;
    const calls: TvCall[] = (data.now_calling ?? [])
      .filter((item) => !!item?.ticket)
      .map((item) => ({
        ticket: item.ticket,
        station_id: data.station_id,
        service_point_id: item.service_point?.id,
        service_point_label: item.service_point?.label ?? item.service_point_label ?? '',
        status: item.status ?? 'CALLED',
        at: item.called_at ?? item.at,
      }));
    this.nowCalling.update((list) => [
      ...calls,
      ...list.filter((c) => c.station_id !== data.station_id),
    ]);
    const waiting =
      data.counts?.waiting ?? data.entries?.filter((e) => e.status === 'WAITING').length;
    if (typeof waiting === 'number') this.setWaiting(data.station_id, waiting);
  }

  private setWaiting(stationId: string, waiting: number): void {
    this.waiting.update((all) => ({ ...all, [stationId]: waiting }));
  }

  private rememberNames(calls: TvCall[]): void {
    const learned: Record<string, Record<string, string>> = {};
    for (const call of calls) {
      if (call.station_name && Object.keys(call.station_name).length) {
        learned[call.station_id] = { ...learned[call.station_id], ...call.station_name };
      }
    }
    if (Object.keys(learned).length) {
      this.stationNames.update((names) => {
        const next = { ...names };
        for (const [id, value] of Object.entries(learned)) next[id] = { ...next[id], ...value };
        return next;
      });
    }
  }
}

function fromDisplayCall(call: DisplayCall, status?: string): TvCall {
  return {
    ticket: call.ticket,
    station_id: call.station_id ?? '',
    station_name: call.station_name,
    service_point_label: call.service_point_label ?? '',
    priority: call.priority,
    series_name: call.series_name ?? null,
    counters: call.counters ?? null,
    status,
    at: call.at,
  };
}

function fromEntryEvent(data: EntryEvent, status: string): TvCall {
  return {
    ticket: data.ticket,
    station_id: data.station_id,
    service_point_id: data.service_point?.id,
    service_point_label: data.service_point?.label ?? '',
    priority: priorityOf(data),
    status,
    at: data.at,
  };
}

/**
 * Priority of an entry event when the payload says so (`priority`, or a non-STANDARD `category`).
 * The ticket letter names a series (counter group), not a priority level, so it is never used.
 */
function priorityOf(data: EntryEvent): boolean | undefined {
  const extra = data as EntryEvent & { priority?: unknown; category?: unknown };
  if (typeof extra.priority === 'boolean') return extra.priority;
  if (typeof extra.category === 'string') return extra.category !== 'STANDARD';
  return undefined;
}

function sameRoom(a: TvCall, b: TvCall): boolean {
  if (a.station_id !== b.station_id) return false;
  if (a.service_point_id && b.service_point_id) return a.service_point_id === b.service_point_id;
  return !!a.service_point_label && a.service_point_label === b.service_point_label;
}

function time(call: TvCall): number {
  const t = call.at ? Date.parse(call.at) : NaN;
  return Number.isNaN(t) ? 0 : t;
}

/** Newest first; items without a timestamp keep their order at the end. */
function byTime(list: TvCall[]): TvCall[] {
  return [...list].sort((a, b) => time(b) - time(a));
}

/** Keep at most `RECENT_MAX` recent calls per station. */
function trim(list: TvCall[]): TvCall[] {
  const counts = new Map<string, number>();
  return byTime(list).filter((call) => {
    const n = (counts.get(call.station_id) ?? 0) + 1;
    counts.set(call.station_id, n);
    return n <= RECENT_MAX;
  });
}
