import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ApiError, StaffApi } from '@hqs/api';
import { SseClient, SseConnection, SseEvent } from '@hqs/sse';
import { Subject, Subscription } from 'rxjs';
import { environment } from '../../environments/environment';
import { StaffContext } from '../auth/staff-context.service';
import { StationQueueStore } from './queue.store';

/** Coalesce bursts of `queue.updated` into one API-S01 reload. */
const REFRESH_DEBOUNCE_MS = 250;

/**
 * Keeps a `StationQueueStore` current for one station: loads API-S01, listens to the staff stream
 * (API-S02, fetch reader with the JWT) and polls the view every `pollIntervalMs` while the stream
 * is down. Provide it (and the store) on the page component so it dies with the page.
 */
@Injectable()
export class QueueFeed {
  readonly store = inject(StationQueueStore);
  private readonly api = inject(StaffApi);
  private readonly sse = inject(SseClient);
  private readonly context = inject(StaffContext);

  private connection: SseConnection | undefined;
  private subscriptions = new Subscription();
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly connectionSignal = signal<SseConnection | undefined>(undefined);

  readonly stationId = signal('');
  readonly state = computed(() => this.connectionSignal()?.state() ?? 'connecting');
  readonly polling = computed(() => this.state() === 'polling');
  /** Every event of the staff stream, for page parts outside the store (e.g. the capacity alert banner, EV-17/EV-18). */
  readonly events$ = new Subject<SseEvent>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  start(stationId: string): void {
    if (stationId === this.stationId() && this.connection) return;
    this.stop();
    this.stationId.set(stationId);
    this.store.reset();
    if (!stationId) return;

    void this.refresh();

    const connection = this.sse.fetchStream(this.api.stationStreamUrl(stationId), {
      headers: () => this.context.streamHeaders(),
    });
    this.connection = connection;
    this.connectionSignal.set(connection);

    this.subscriptions = new Subscription();
    this.subscriptions.add(
      connection.events$.subscribe((event) => {
        this.events$.next(event);
        if (this.store.apply(event) === 'refresh') this.scheduleRefresh();
      }),
    );
    this.subscriptions.add(
      this.sse
        .pollWhileDown(connection, () => this.api.stationQueue(stationId), {
          intervalMs: environment.pollIntervalMs,
          onError: (err) => this.store.setError(ApiError.from(err)),
        })
        .subscribe((view) => this.store.setView(view)),
    );
  }

  /** Reload API-S01 now. */
  async refresh(): Promise<void> {
    const stationId = this.stationId();
    if (!stationId) return;
    try {
      const view = await this.api.stationQueue(stationId);
      if (stationId === this.stationId()) this.store.setView(view);
    } catch (err) {
      if (stationId === this.stationId()) this.store.setError(ApiError.from(err));
    }
  }

  scheduleRefresh(delayMs = REFRESH_DEBOUNCE_MS): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => void this.refresh(), delayMs);
  }

  stop(): void {
    clearTimeout(this.refreshTimer);
    this.subscriptions.unsubscribe();
    this.connection?.close();
    this.connection = undefined;
    this.connectionSignal.set(undefined);
  }
}
