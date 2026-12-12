import { computed, Injectable, signal } from '@angular/core';
import {
  DisplayAnnounceEvent,
  DoorSnapshot,
  EntryEvent,
  HeartbeatEvent,
  QueueUpdatedEvent,
  ServicePointPauseEvent,
  ServicePointRef,
  StationRef,
} from '@hqs/api';
import { SseEvent } from '@hqs/sse';

/**
 * SSE event names the door folds. API-D06 sends EV-03, EV-04, EV-05, EV-06, EV-08, EV-13 and the
 * break events EV-15/EV-16 (`service_point.paused` / `resumed`);
 * `entry.no_show`, `entry.skipped` and `queue.updated` are tolerated should the hub widen the
 * audience.
 */
export const DOOR_EVENTS = [
  'entry.called',
  'entry.recalled',
  'entry.serving',
  'entry.done',
  'entry.no_show',
  'entry.skipped',
  'queue.updated',
  'display.announce',
  'service_point.paused',
  'service_point.resumed',
  'heartbeat',
] as const;

/** How many upcoming tickets the panel shows. */
export const NEXT_MAX = 2;

export type DoorStatus = 'called' | 'serving' | 'free' | 'paused';

/**
 * The door snapshot (API-D07) with the optional staff fields a later backend may add. Staff
 * names are allowed on a door (SCR-15); patient fields are never read.
 */
export interface DoorSnapshotView extends DoorSnapshot {
  staff_name?: string | null;
  staff?: { name?: string | null } | null;
  doctor?: { name?: string | null } | null;
}

/**
 * State of one door panel: the ticket called or being served at this service point, the next
 * tickets of the station and the room/station labels. Pure signals, no I/O; `App` feeds it.
 */
@Injectable()
export class DoorStore {
  readonly servicePoint = signal<ServicePointRef | null>(null);
  readonly station = signal<StationRef | null>(null);
  /** `{ms, en}` station names learned from `display.announce`; the snapshot has the BM name. */
  readonly stationNames = signal<Record<string, string>>({});
  readonly staffName = signal<string | null>(null);
  readonly current = signal<string | null>(null);
  readonly currentStatus = signal<'CALLED' | 'SERVING' | null>(null);
  readonly next = signal<string[]>([]);
  /** Room on break ("Rehat", API-S23): no number at the door while it is. */
  readonly paused = signal(false);
  readonly pauseReason = signal<string | null>(null);
  readonly waiting = signal<number | null>(null);
  /** Incremented on every call/recall; drives the flash animation. */
  readonly flashSeq = signal(0);
  readonly lastHeartbeat = signal<string | null>(null);
  readonly updatedAt = signal<string | null>(null);

  readonly loaded = computed(() => this.updatedAt() !== null);

  readonly status = computed<DoorStatus>(() => {
    if (this.paused()) return 'paused';
    if (!this.current()) return 'free';
    return this.currentStatus() === 'SERVING' ? 'serving' : 'called';
  });

  /** Upcoming tickets, without the one at the door, at most `NEXT_MAX`. */
  readonly nextUp = computed(() =>
    this.next()
      .filter((ticket) => ticket !== this.current())
      .slice(0, NEXT_MAX),
  );

  /** Replace the state with a snapshot; the status of an unchanged current ticket is kept. */
  setSnapshot(snapshot: DoorSnapshotView): void {
    const sp = snapshot.service_point;
    this.servicePoint.set(sp ? { id: sp.id, label: sp.label } : null);
    const station = snapshot.station;
    this.station.set(
      station ? { id: station.id, name: station.name, type: station.type, name_en: station.name_en } : null,
    );
    this.staffName.set(staffNameOf(snapshot));
    const current = typeof snapshot.current === 'string' && snapshot.current ? snapshot.current : null;
    if (current !== this.current()) {
      this.current.set(current);
      this.currentStatus.set(current ? 'CALLED' : null);
    }
    this.next.set((snapshot.next ?? []).filter((t): t is string => typeof t === 'string' && !!t));
    this.paused.set(snapshot.paused === true);
    this.pauseReason.set(snapshot.paused === true ? (snapshot.pause_reason ?? null) : null);
    this.updatedAt.set(snapshot.updated_at ?? new Date().toISOString());
  }

  /** Fold one live event into the state. Unknown event types are ignored. */
  apply(event: SseEvent): void {
    switch (event.type) {
      case 'entry.called':
      case 'entry.recalled': {
        const data = event.data as EntryEvent;
        if (!data?.ticket) break;
        this.current.set(data.ticket);
        this.currentStatus.set('CALLED');
        this.next.update((list) => list.filter((t) => t !== data.ticket));
        this.flashSeq.update((n) => n + 1);
        if (data.service_point?.label) {
          const sp = data.service_point;
          this.servicePoint.update((old) => ({ id: sp.id ?? old?.id, label: sp.label }));
        }
        break;
      }
      case 'entry.serving': {
        const data = event.data as EntryEvent;
        if (!data?.ticket) break;
        if (!this.current() || this.current() === data.ticket) {
          this.current.set(data.ticket);
          this.currentStatus.set('SERVING');
        }
        break;
      }
      case 'entry.done':
      case 'entry.no_show':
      case 'entry.skipped': {
        const data = event.data as EntryEvent;
        if (data?.ticket && data.ticket === this.current()) {
          this.current.set(null);
          this.currentStatus.set(null);
        }
        break;
      }
      case 'queue.updated': {
        const data = event.data as QueueUpdatedEvent;
        if (typeof data?.waiting === 'number') this.waiting.set(data.waiting);
        break;
      }
      case 'display.announce': {
        const data = event.data as DisplayAnnounceEvent;
        if (data?.station_name) {
          this.stationNames.update((names) => ({ ...names, ...data.station_name }));
        }
        break;
      }
      case 'service_point.paused':
      case 'service_point.resumed': {
        const data = event.data as ServicePointPauseEvent;
        const sp = this.servicePoint();
        if (data?.service_point?.id && sp?.id && data.service_point.id !== sp.id) break;
        const paused = event.type === 'service_point.paused';
        this.paused.set(paused);
        this.pauseReason.set(paused ? (data?.reason ?? null) : null);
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
}

function staffNameOf(snapshot: DoorSnapshotView): string | null {
  const name = snapshot.staff_name ?? snapshot.staff?.name ?? snapshot.doctor?.name;
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}
