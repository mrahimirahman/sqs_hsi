import { computed, Injectable, signal } from '@angular/core';
import {
  ApiError,
  ProblemCodes,
  TrackerCalledEvent,
  TrackerDoneEvent,
  TrackerPositionEvent,
  VisitView,
} from '@hqs/api';
import { SseEvent } from '@hqs/sse';

export type TrackerView =
  | 'loading'
  | 'waiting'
  | 'called'
  | 'done'
  | 'expired'
  | 'error';

/** SSE event names of the patient stream (API-P04). */
export const TRACKER_EVENTS = [
  'tracker.position',
  'tracker.called',
  'tracker.done',
  'heartbeat',
] as const;

const CALLED_STATUSES = new Set(['CALLED', 'SERVING']);

/**
 * State of one tracker page: the latest snapshot plus the live events folded into it.
 * Pure signals, no I/O, so it is easy to test; `TrackerPage` feeds it.
 */
@Injectable()
export class TrackerStore {
  readonly visit = signal<VisitView | null>(null);
  readonly called = signal<TrackerCalledEvent | null>(null);
  readonly done = signal<TrackerDoneEvent | null>(null);
  readonly error = signal<ApiError | null>(null);
  readonly lastHeartbeat = signal<string | null>(null);
  /** The patient tapped "I am on my way": show the compact banner instead of the full screen. */
  readonly acknowledged = signal(false);

  /** The patient withdrew this companion link (API-P19): 404 LINK_REVOKED. */
  readonly revoked = computed(() => !!this.error()?.is('LINK_REVOKED'));

  readonly expired = computed(() => {
    const err = this.error();
    return !!err && (err.status === 410 || err.is(ProblemCodes.TokenExpired) || this.revoked());
  });

  /** Read with a companion link: read-only, no actions that speak for the patient. */
  readonly isCompanion = computed(() => this.visit()?.role === 'companion');

  readonly isCalled = computed(() => {
    const status = this.visit()?.current?.entry_status;
    return !!this.called() || (!!status && CALLED_STATUSES.has(status));
  });

  readonly isServing = computed(
    () => this.visit()?.current?.entry_status === 'SERVING',
  );

  readonly isDone = computed(() => {
    const visit = this.visit();
    return !!this.done() || visit?.status === 'COMPLETED';
  });

  readonly view = computed<TrackerView>(() => {
    if (this.expired()) return 'expired';
    const visit = this.visit();
    if (!visit) return this.error() ? 'error' : 'loading';
    if (this.isDone()) return 'done';
    if (this.isCalled() && !this.acknowledged()) return 'called';
    return 'waiting';
  });

  /** Where the patient should go when called: the event label, else the snapshot's service point. */
  readonly servicePointLabel = computed(
    () =>
      this.called()?.service_point_label ??
      this.visit()?.current?.service_point ??
      '',
  );

  reset(): void {
    this.visit.set(null);
    this.called.set(null);
    this.done.set(null);
    this.error.set(null);
    this.lastHeartbeat.set(null);
    this.acknowledged.set(false);
  }

  setVisit(visit: VisitView): void {
    this.error.set(null);
    this.visit.set(visit);
    const status = visit.current?.entry_status;
    if (!status || !CALLED_STATUSES.has(status)) {
      // The snapshot says we are no longer called (served, moved on): drop the stale event.
      this.called.set(null);
      this.acknowledged.set(false);
    }
  }

  setError(error: ApiError): void {
    this.error.set(error);
  }

  acknowledgeCall(): void {
    this.acknowledged.set(true);
  }

  /**
   * Fold a live event into the state. Returns `'refresh'` when the event implies a change the
   * payload does not fully describe (a new station), so the caller should reload the snapshot.
   */
  apply(event: SseEvent): 'refresh' | undefined {
    switch (event.type) {
      case 'tracker.position':
        return this.applyPosition(event.data as TrackerPositionEvent);
      case 'tracker.called': {
        const data = event.data as TrackerCalledEvent;
        this.called.set(data);
        this.acknowledged.set(false);
        this.patchCurrent({
          entry_status: 'CALLED',
          service_point: data.service_point_label,
        });
        return undefined;
      }
      case 'tracker.done': {
        const data = event.data as TrackerDoneEvent;
        this.done.set(data);
        const visit = this.visit();
        if (visit) {
          this.visit.set({
            ...visit,
            status: 'COMPLETED',
            summary: {
              total_min: data.total_min ?? visit.summary?.total_min,
              completed_at: data.completed_at ?? visit.summary?.completed_at,
            },
          });
        }
        return 'refresh';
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

  private applyPosition(data: TrackerPositionEvent): 'refresh' | undefined {
    const visit = this.visit();
    if (!visit) return 'refresh';
    const previousStation = visit.current?.station?.id;
    this.patchCurrent({
      station: data.station
        ? { ...visit.current?.station, ...data.station }
        : visit.current?.station,
      entry_status: data.entry_status ?? visit.current?.entry_status,
      ahead: data.ahead,
      estimate_min: data.estimate_min,
      // an event without a range (older core) must not leave a stale range next to a fresh estimate_min
      estimate_range: data.estimate_range ?? null,
      estimate_source: data.estimate_source ?? null,
      estimate_confidence: data.estimate_confidence ?? null,
      now_calling: data.now_calling,
      held: data.held,
      pharmacy_stage: data.pharmacy_stage,
      late: data.late ?? visit.current?.late,
    });
    if (data.entry_status && !CALLED_STATUSES.has(data.entry_status)) {
      this.called.set(null);
      this.acknowledged.set(false);
    }
    // The lab sample was taken with nothing live after it (V16): the snapshot says what comes next.
    if (data.entry_status === 'DONE') return 'refresh';
    // A different station means the journey advanced: the step list needs the snapshot.
    return data.station && data.station.id !== previousStation ? 'refresh' : undefined;
  }

  private patchCurrent(patch: Partial<NonNullable<VisitView['current']>>): void {
    const visit = this.visit();
    if (!visit) return;
    this.visit.set({ ...visit, current: { ...visit.current, ...patch } });
  }
}
