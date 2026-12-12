import { computed, Injectable, signal } from '@angular/core';
import {
  ApiError,
  EntryEvent,
  QueueEntryStatus,
  QueueEntryView,
  QueueUpdatedEvent,
  ServicePointPauseEvent,
  ServicePointState,
  StationQueueView,
} from '@hqs/api';
import { SseEvent } from '@hqs/sse';
import { isActive, isMissed } from './labels';

/** Event names of the staff stream (API-S02, SseHub STAFF audience). */
export const STAFF_EVENTS = [
  'queue.snapshot',
  'queue.updated',
  'entry.called',
  'entry.recalled',
  'entry.serving',
  'entry.done',
  'entry.no_show',
  'entry.skipped',
  'entry.arrived',
  'station.status',
  'pharmacy.stage_changed',
  'service_point.paused',
  'service_point.resumed',
  'heartbeat',
] as const;

/** EV-01 payload: statuses by ticket; the full rows need API-S01. */
interface SnapshotEvent {
  station_id?: string;
  entries?: { ticket: string; status?: string; category?: string; eligible?: boolean }[];
  now_calling?: unknown[];
  updated_at?: string;
}

interface StationStatusEvent {
  station_id?: string;
  status?: string;
  occupancy?: number;
  virtual_hold?: boolean;
}

interface PharmacyStageEvent extends EntryEvent {
  stage?: string;
}

const RECENT_DONE_MAX = 20;

/**
 * State of one station for the staff screens: the latest API-S01 view with the live events folded
 * in. Pure signals, no I/O (`QueueFeed` feeds it), so it is easy to test. `apply()` returns
 * `'refresh'` when an event implies a change the payload does not fully describe (order,
 * eligibility, a row we have not seen) and the caller should reload the view.
 */
@Injectable()
export class StationQueueStore {
  readonly view = signal<StationQueueView | null>(null);
  readonly error = signal<ApiError | null>(null);
  readonly lastHeartbeat = signal<string | null>(null);
  /** Entries completed while this screen was open (the live view drops them). */
  readonly recentDone = signal<QueueEntryView[]>([]);
  /** Rooms/counters by id with their break state (API-S23..S25, EV-15/EV-16). */
  readonly servicePoints = signal<Record<string, ServicePointState>>({});
  /** Bumped on every API-S01 view from the server, so dependants (the next preview) reload with it. */
  readonly viewVersion = signal(0);

  readonly station = computed(() => this.view()?.station ?? null);
  readonly stationId = computed(() => this.station()?.id ?? null);
  readonly stationName = computed(() => this.station()?.name ?? this.stationId() ?? '');
  readonly entries = computed(() => this.view()?.entries ?? []);
  readonly counts = computed(() => this.view()?.counts ?? {});
  readonly loaded = computed(() => this.view() !== null);

  /** CALLED/SERVING entries at the station (grid rows merged with `now_calling`). */
  readonly active = computed(() => {
    const seen = new Set<string>();
    const out: QueueEntryView[] = [];
    for (const e of [...this.entries(), ...(this.view()?.now_calling ?? [])]) {
      if (isActive(e.status) && !seen.has(e.entry_id)) {
        seen.add(e.entry_id);
        out.push(e);
      }
    }
    return out;
  });

  readonly missed = computed(() => this.entries().filter((e) => isMissed(e.status)));

  /** The entry a given room/counter is working on, if any. */
  currentAt(servicePointId: string): QueueEntryView | null {
    return this.active().find((e) => e.service_point?.id === servicePointId) ?? null;
  }

  reset(): void {
    this.view.set(null);
    this.error.set(null);
    this.lastHeartbeat.set(null);
    this.recentDone.set([]);
    this.servicePoints.set({});
  }

  setView(view: StationQueueView): void {
    this.error.set(null);
    this.view.set(view);
    this.viewVersion.update((n) => n + 1);
  }

  /** Record a room's state from API-S23..S25. */
  setServicePoint(state: ServicePointState): void {
    this.servicePoints.update((all) => ({ ...all, [state.id]: state }));
  }

  setError(error: ApiError): void {
    this.error.set(error);
  }

  /** Fold the entry a command returned (faster than waiting for the stream). */
  upsert(entry: QueueEntryView): void {
    const view = this.view();
    if (!view) return;
    if (entry.status === 'DONE') {
      this.remember(entry);
      this.setEntries(view.entries.filter((e) => e.entry_id !== entry.entry_id), 1);
      return;
    }
    const exists = view.entries.some((e) => e.entry_id === entry.entry_id);
    this.setEntries(
      exists
        ? view.entries.map((e) => (e.entry_id === entry.entry_id ? { ...e, ...entry } : e))
        : [...view.entries, entry],
    );
  }

  apply(event: SseEvent): 'refresh' | undefined {
    switch (event.type) {
      case 'queue.snapshot':
        return this.applySnapshot(event.data as SnapshotEvent);
      case 'queue.updated': {
        const data = event.data as QueueUpdatedEvent;
        const view = this.view();
        if (view && typeof data.waiting === 'number') {
          this.view.set({ ...view, counts: { ...view.counts, waiting: data.waiting }, updated_at: data.at });
        }
        return 'refresh';
      }
      case 'entry.called':
      case 'entry.recalled':
        return this.patchEntry(event.data as EntryEvent, 'CALLED');
      case 'entry.serving':
        return this.patchEntry(event.data as EntryEvent, 'SERVING');
      case 'entry.skipped':
        return this.patchEntry(event.data as EntryEvent, 'SKIPPED');
      case 'entry.no_show':
        return this.patchEntry(event.data as EntryEvent, 'NO_SHOW');
      case 'entry.arrived': {
        const data = event.data as EntryEvent & { arrived_at?: string; at?: string };
        const view = this.view();
        if (!view) return 'refresh';
        if (!view.entries.some((e) => e.entry_id === data.entry_id)) return 'refresh';
        this.setEntries(
          view.entries.map((e) =>
            e.entry_id === data.entry_id
              ? { ...e, arrived_at: data.arrived_at ?? data.at ?? e.arrived_at, presence: 'PHYSICAL' as const }
              : e,
          ),
        );
        return undefined;
      }
      case 'entry.done':
        return this.applyDone(event.data as EntryEvent);
      case 'pharmacy.stage_changed': {
        const data = event.data as PharmacyStageEvent;
        const view = this.view();
        if (!view) return 'refresh';
        const found = view.entries.some((e) => e.entry_id === data.entry_id);
        if (!found) return 'refresh';
        this.setEntries(
          view.entries.map((e) =>
            e.entry_id === data.entry_id
              ? { ...e, pharmacy_stage: (data.stage as QueueEntryView['pharmacy_stage']) ?? e.pharmacy_stage }
              : e,
          ),
        );
        return undefined;
      }
      case 'station.status': {
        const data = event.data as StationStatusEvent;
        const view = this.view();
        if (!view) return undefined;
        this.view.set({
          ...view,
          station: {
            ...view.station,
            status: data.status ?? view.station.status,
            occupancy: data.occupancy ?? view.station.occupancy,
            virtual_hold: data.virtual_hold ?? view.station.virtual_hold,
          },
        });
        return undefined;
      }
      case 'service_point.paused':
      case 'service_point.resumed': {
        const data = event.data as ServicePointPauseEvent;
        const id = data?.service_point?.id;
        if (!id) return undefined;
        const paused = event.type === 'service_point.paused';
        this.servicePoints.update((all) => ({
          ...all,
          [id]: {
            ...all[id],
            id,
            label: data.service_point?.label ?? all[id]?.label,
            paused,
            paused_at: paused ? (data.paused_at ?? data.at ?? null) : null,
            pause_reason: paused ? (data.reason ?? null) : null,
            paused_by: paused ? all[id]?.paused_by : null,
          },
        }));
        return undefined;
      }
      case 'heartbeat':
        this.lastHeartbeat.set(
          (event.data as { at?: string } | null)?.at ?? new Date().toISOString(),
        );
        return undefined;
      default:
        return undefined;
    }
  }

  private applySnapshot(data: SnapshotEvent): 'refresh' | undefined {
    const view = this.view();
    if (!view || !data.entries) return 'refresh';
    const byTicket = new Map(data.entries.map((e) => [e.ticket, e]));
    this.setEntries(
      view.entries.map((e) => {
        const s = byTicket.get(e.ticket);
        return s
          ? {
              ...e,
              status: (s.status as QueueEntryStatus) ?? e.status,
              eligible: s.eligible ?? e.eligible,
            }
          : e;
      }),
    );
    return 'refresh';
  }

  private patchEntry(data: EntryEvent, status: QueueEntryStatus): 'refresh' | undefined {
    const view = this.view();
    if (!view) return 'refresh';
    const match = (e: QueueEntryView) =>
      (data.entry_id && e.entry_id === data.entry_id) || (!data.entry_id && e.ticket === data.ticket);
    if (!view.entries.some(match)) return 'refresh';
    this.setEntries(
      view.entries.map((e) =>
        match(e)
          ? {
              ...e,
              status: (data.status as QueueEntryStatus) ?? status,
              call_count: data.call_count ?? e.call_count,
              service_point: data.service_point ?? e.service_point,
              called_at: status === 'CALLED' ? data.at : e.called_at,
              reason: isActive(status) || isMissed(status) ? status : e.reason,
            }
          : e,
      ),
    );
    return undefined;
  }

  private applyDone(data: EntryEvent): 'refresh' | undefined {
    const view = this.view();
    if (!view) return 'refresh';
    const done = view.entries.find((e) => e.entry_id === data.entry_id || e.ticket === data.ticket);
    if (!done) return 'refresh';
    this.remember({ ...done, status: 'DONE', service_point: data.service_point ?? done.service_point });
    this.setEntries(view.entries.filter((e) => e !== done), 1);
    return undefined;
  }

  private remember(entry: QueueEntryView): void {
    this.recentDone.set(
      [entry, ...this.recentDone().filter((e) => e.entry_id !== entry.entry_id)].slice(0, RECENT_DONE_MAX),
    );
  }

  /** Replace the rows and recompute the counts the way QueueQueries does (done is cumulative). */
  private setEntries(entries: QueueEntryView[], doneDelta = 0): void {
    const view = this.view();
    if (!view) return;
    const nowCalling = entries.filter((e) => isActive(e.status));
    this.view.set({
      ...view,
      entries,
      now_calling: nowCalling,
      counts: {
        ...view.counts,
        waiting: entries.filter((e) => e.status === 'WAITING').length,
        called: nowCalling.length,
        no_show: entries.filter((e) => isMissed(e.status)).length,
        priority: entries.filter((e) => !e.ticket.toUpperCase().startsWith('A')).length,
        done: (view.counts.done ?? 0) + doneDelta,
      },
    });
  }
}
