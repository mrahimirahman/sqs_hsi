import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ApiError, DeviceDisplaysApi, DisplaySnapshot } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { SseClient, SseConnection } from '@hqs/sse';
import { PwaBarsComponent } from '@hqs/ui';
import { EMPTY, Subscription, switchMap, timer } from 'rxjs';
import { TvLabels } from './labels';
import { StationColumnComponent } from './station-column.component';
import { ChipState, TvHeaderComponent } from './tv-header.component';
import { TV_CONFIG } from './tv-config';
import { Announcement, TvStore } from './tv.store';

/** No event (heartbeats come every 15 s) for this long means the stream is silently dead. */
export const STALE_AFTER_MS = 45_000;
/** How long an announcement stays in the footer ticker. */
export const ANNOUNCE_MS = 10_000;
/**
 * While live, re-fetch the snapshot now and then: the TV audience receives no `entry.done`
 * (API-D04), so a finished call only leaves "now calling" when the room's next call arrives.
 */
export const RESYNC_INTERVAL_MS = 60_000;

/**
 * Waiting-area TV (SCR-14) for a 16:9 panel: loads the snapshot (API-D05), listens to the device
 * stream (API-D04) through the fetch reader (the device key travels in a header) and polls the
 * snapshot every few seconds while the stream is down. Everything shown comes from `TvStore`.
 */
@Component({
  selector: 'app-root',
  imports: [TvHeaderComponent, StationColumnComponent, PwaBarsComponent],
  providers: [TvStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'tv-shell',
    '(window:resize)': 'measure()',
  },
  template: `
    <app-tv-header [columns]="store.columns()" [now]="now()" [state]="chipState()" />
    <hqs-pwa-bars [showInstall]="false" />

    <main class="tv-main" [style.--tv-cols]="columnCount()">
      @if (store.loaded()) {
        @for (column of store.columns(); track column.station.id) {
          <app-station-column
            [column]="column"
            [flashSeq]="store.flashSeq()"
            [size]="ticketSize()"
          />
        } @empty {
          <section class="tv-message hqs-card">
            {{ labels.primary('tv.empty') }}
            <span class="tv-message__en">{{ labels.secondary('tv.empty') }}</span>
          </section>
        }
      } @else if (error()) {
        <section class="tv-message hqs-card">
          {{ labels.primary('tv.error') }}
          <span class="tv-message__en">{{ labels.secondary('tv.error') }}</span>
        </section>
      } @else {
        <section class="tv-message hqs-card hqs-muted">{{ labels.primary('common.loading') }}</section>
      }
    </main>

    <footer class="tv-footer">
      @if (store.announcement(); as announcement) {
        <div class="tv-ticker" role="status" [attr.data-seq]="announcement.seq">
          <span class="tv-ticker__label">
            {{ labels.primary('tv.proceed') }}
            <span class="tv-ticker__en">· {{ labels.secondary('tv.proceed') }}</span>
          </span>
          <span class="tv-ticker__ticket">{{ announcement.ticket }}</span>
          <span class="tv-ticker__arrow" aria-hidden="true">→</span>
          <span class="tv-ticker__room">
            {{ labels.room(announcement.service_point_label) }}
            @if (stationOf(announcement); as station) {
              <span class="tv-ticker__station">· {{ station }}</span>
            }
          </span>
        </div>
      } @else if (chipState() === 'polling') {
        <div class="tv-note">
          {{ labels.primary('tv.conn.polling') }}:
          {{ labels.primary('tv.conn.polling.note', { s: pollSeconds }) }}
          <span class="tv-note__en">{{ labels.secondary('tv.conn.polling.note', { s: pollSeconds }) }}</span>
        </div>
      } @else {
        <div class="tv-note">
          {{ labels.primary('tv.footer.note') }}
          <span class="tv-note__en">{{ labels.secondary('tv.footer.note') }}</span>
        </div>
      }
      <div class="tv-footer__device">{{ config.deviceId }}</div>
    </footer>
  `,
})
export class App {
  protected readonly store = inject(TvStore);
  protected readonly labels = inject(TvLabels);
  protected readonly config = inject(TV_CONFIG);
  private readonly api = inject(DeviceDisplaysApi);
  private readonly sse = inject(SseClient);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly now = signal(new Date());
  protected readonly error = signal<ApiError | null>(null);
  protected readonly pollSeconds = Math.max(1, Math.round(this.config.pollIntervalMs / 1000));
  private readonly width = signal(typeof window === 'undefined' ? 1920 : window.innerWidth);
  private readonly connectionSignal = signal<SseConnection | undefined>(undefined);
  private readonly lastEventAt = signal(Date.now());
  private connection: SseConnection | undefined;
  private subscriptions = new Subscription();

  protected readonly connectionState = computed(
    () => this.connectionSignal()?.state() ?? 'connecting',
  );

  /** The header chip: the stream state, or `stale` when a live stream went quiet. */
  protected readonly chipState = computed<ChipState>(() => {
    const state = this.connectionState();
    if (state === 'live' && this.now().getTime() - this.lastEventAt() > STALE_AFTER_MS) {
      return 'stale';
    }
    return state;
  });

  protected readonly columnCount = computed(() => Math.max(1, this.store.columns().length));

  /** Main ticket size: about 22 % of the column width (five bold digits must fit inside the card), between 64 and 200 px. */
  protected readonly ticketSize = computed(() => {
    const perColumn = this.width() / this.columnCount();
    return Math.max(64, Math.min(200, Math.floor(perColumn * 0.22)));
  });

  constructor() {
    if (this.config.lang) this.i18n.setLang(this.config.lang);
    const clock = setInterval(() => this.now.set(new Date()), 1000);
    this.destroyRef.onDestroy(() => {
      clearInterval(clock);
      this.stop();
    });
    // An announcement leaves the footer after a while unless a newer one replaced it.
    effect((onCleanup) => {
      const announcement = this.store.announcement();
      if (!announcement) return;
      const handle = setTimeout(
        () => this.store.clearAnnouncement(announcement.seq),
        ANNOUNCE_MS,
      );
      onCleanup(() => clearTimeout(handle));
    });
    this.start();
  }

  protected measure(): void {
    this.width.set(window.innerWidth);
  }

  protected stationOf(announcement: Announcement): string {
    return this.labels.pick(announcement.station_name, this.labels.lang(), '');
  }

  private start(): void {
    this.stop();
    void this.refresh();

    const connection = this.sse.fetchStream(this.api.displayStreamUrl(this.config.deviceId), {
      headers: () => this.api.deviceHeaders(),
    });
    this.connection = connection;
    this.connectionSignal.set(connection);

    this.subscriptions = new Subscription();
    this.subscriptions.add(
      connection.events$.subscribe((event) => {
        this.lastEventAt.set(Date.now());
        this.store.apply(event);
      }),
    );
    this.subscriptions.add(
      connection.state$.subscribe((state) => {
        if (state === 'live') this.lastEventAt.set(Date.now());
      }),
    );
    this.subscriptions.add(
      this.sse
        .pollWhileDown(connection, () => this.api.displaySnapshot(this.config.deviceId), {
          intervalMs: this.config.pollIntervalMs,
          onError: (err) => this.error.set(ApiError.from(err)),
        })
        .subscribe((snapshot) => this.applySnapshot(snapshot)),
    );
    this.subscriptions.add(
      connection.state$
        .pipe(
          switchMap((state) =>
            state === 'live' ? timer(RESYNC_INTERVAL_MS, RESYNC_INTERVAL_MS) : EMPTY,
          ),
        )
        .subscribe(() => void this.refresh()),
    );
  }

  private async refresh(): Promise<void> {
    try {
      this.applySnapshot(await this.api.displaySnapshot(this.config.deviceId));
    } catch (err) {
      this.error.set(ApiError.from(err));
    }
  }

  private applySnapshot(snapshot: DisplaySnapshot): void {
    this.error.set(null);
    this.store.setSnapshot(snapshot);
  }

  private stop(): void {
    this.subscriptions.unsubscribe();
    this.connection?.close();
    this.connection = undefined;
  }
}
