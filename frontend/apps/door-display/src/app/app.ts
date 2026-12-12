import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { ApiError, DeviceDisplaysApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { SseClient, SseConnection } from '@hqs/sse';
import { PwaBarsComponent, TicketComponent } from '@hqs/ui';
import { EMPTY, Subscription, switchMap, timer } from 'rxjs';
import { DOOR_CONFIG } from './door-config';
import { DoorSnapshotView, DoorStore } from './door.store';
import { DoorLabels } from './labels';

/** What the header chip reports: the stream state, or `stale` when heartbeats stopped. */
export type ChipState = 'connecting' | 'live' | 'polling' | 'stale' | 'closed';

/** No event (heartbeats come every 15 s) for this long means the stream is silently dead. */
export const STALE_AFTER_MS = 45_000;
/** While live, re-fetch the snapshot now and then as a safety net for missed events. */
export const RESYNC_INTERVAL_MS = 60_000;

const TIME_ZONE = 'Asia/Kuala_Lumpur';

/**
 * Room door display (SCR-15) for a small landscape or portrait panel: loads the snapshot
 * (API-D07), listens to the service-point stream (API-D06) through the fetch reader (the device
 * key travels in a header) and polls the snapshot while the stream is down. Shows the ticket
 * called or being served at this room, never a patient name; the doctor's name is allowed.
 */
@Component({
  selector: 'app-root',
  imports: [TicketComponent, PwaBarsComponent],
  providers: [DoorStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'door-shell',
    '(window:resize)': 'measure()',
  },
  template: `
    <hqs-pwa-bars [showInstall]="false" />
    <div class="door" [attr.data-status]="store.status()">
      <header class="door-header">
        <span class="door-header__logo" aria-hidden="true">
          <span class="hqs-icon">door_front</span>
        </span>
        <div class="door-header__room">
          <h1 class="door-header__label">{{ roomLine() }}</h1>
          @if (roomLineSecondary()) {
            <div class="door-header__station">{{ roomLineSecondary() }}</div>
          }
          @if (store.staffName(); as staff) {
            <div class="door-header__staff">
              {{ labels.primary('door.staff') }}
              <span class="door-header__staff-en">· {{ labels.secondary('door.staff') }}</span>:
              <strong>{{ staff }}</strong>
            </div>
          }
        </div>
        <div class="door-header__right">
          @if (store.paused()) {
            <span class="door-break" role="status" data-testid="door-paused-badge">
              <span class="hqs-icon" aria-hidden="true">pause_circle</span>
              <span>{{ labels.primary('door.paused') }}</span>
              <span class="door-break__en">· {{ labels.secondary('door.paused') }}</span>
            </span>
          }
          <span class="door-chip" [attr.data-state]="chipState()" role="status">
            <span class="door-chip__dot" aria-hidden="true"></span>
            <span>{{ labels.primary('door.conn.' + chipState()) }}</span>
            <span class="door-chip__en">· {{ labels.secondary('door.conn.' + chipState()) }}</span>
          </span>
          <div class="door-header__time">{{ time() }}</div>
        </div>
      </header>

      <main class="door-main">
        @if (store.loaded() && store.paused()) {
          <div class="door-paused" data-testid="door-paused">
            <div class="door-status">
              <div class="door-status__primary">{{ labels.primary('door.wait') }}</div>
              <div class="door-status__secondary">{{ labels.secondary('door.wait') }}</div>
            </div>
            <div class="door-ticket door-ticket--none">
              <hqs-ticket ticket="" [size]="ticketSize()" [onDark]="true" />
            </div>
            @if (store.pauseReason(); as reason) {
              <div class="door-hint">{{ reason }}</div>
            }
          </div>
        } @else if (store.loaded()) {
          <div class="door-status">
            <div class="door-status__primary">{{ labels.primary(statusKey()) }}</div>
            <div class="door-status__secondary">{{ labels.secondary(statusKey()) }}</div>
          </div>
          @for (ticket of currentList(); track ticket + '#' + store.flashSeq()) {
            <div class="door-ticket" [class.door-ticket--flash]="store.flashSeq() > 0">
              <hqs-ticket [ticket]="ticket" [size]="ticketSize()" [onDark]="true" />
            </div>
          } @empty {
            <div class="door-ticket door-ticket--none">
              <hqs-ticket ticket="" [size]="ticketSize()" [onDark]="true" />
            </div>
            <div class="door-hint">
              {{ labels.primary('door.wait') }}
              <span class="door-hint__en">· {{ labels.secondary('door.wait') }}</span>
            </div>
          }
        } @else if (error()) {
          <div class="door-message">
            {{ labels.primary('door.error') }}
            <span class="door-message__en">{{ labels.secondary('door.error') }}</span>
          </div>
        } @else {
          <div class="door-message">{{ labels.primary('common.loading') }}</div>
        }
      </main>

      <footer class="door-footer">
        <div class="door-next">
          <span class="door-next__label">
            {{ labels.primary('door.next') }}
            <span class="door-next__en">· {{ labels.secondary('door.next') }}</span>
          </span>
          @for (ticket of store.nextUp(); track ticket) {
            <span class="door-next__ticket hqs-number">{{ ticket }}</span>
          } @empty {
            <span class="door-next__ticket door-next__ticket--none">—</span>
          }
        </div>
        @if (store.waiting() !== null) {
          <div class="door-waiting">
            {{ labels.primary('door.waiting') }}: <strong class="hqs-number">{{ store.waiting() }}</strong>
          </div>
        }
        @if (chipState() === 'polling') {
          <div class="door-note">
            {{ labels.primary('door.conn.polling.note', { s: pollSeconds }) }}
            <span class="door-next__en">· {{ labels.secondary('door.conn.polling.note', { s: pollSeconds }) }}</span>
          </div>
        }
        <div class="door-footer__device">{{ config.deviceId }} · {{ config.servicePointId }}</div>
      </footer>
    </div>
  `,
})
export class App {
  protected readonly store = inject(DoorStore);
  protected readonly labels = inject(DoorLabels);
  protected readonly config = inject(DOOR_CONFIG);
  private readonly api = inject(DeviceDisplaysApi);
  private readonly sse = inject(SseClient);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly now = signal(new Date());
  protected readonly error = signal<ApiError | null>(null);
  protected readonly pollSeconds = Math.max(1, Math.round(this.config.pollIntervalMs / 1000));
  private readonly width = signal(typeof window === 'undefined' ? 1280 : window.innerWidth);
  private readonly connectionSignal = signal<SseConnection | undefined>(undefined);
  private readonly lastEventAt = signal(Date.now());
  private connection: SseConnection | undefined;
  private subscriptions = new Subscription();

  protected readonly connectionState = computed(
    () => this.connectionSignal()?.state() ?? 'connecting',
  );

  protected readonly chipState = computed<ChipState>(() => {
    const state = this.connectionState();
    if (state === 'live' && this.now().getTime() - this.lastEventAt() > STALE_AFTER_MS) {
      return 'stale';
    }
    return state;
  });

  /** Zero or one ticket; a list so a recall re-creates the element and replays the flash. */
  protected readonly currentList = computed(() => {
    const current = this.store.current();
    return current ? [current] : [];
  });

  protected readonly statusKey = computed(() => {
    switch (this.store.status()) {
      case 'called':
        return 'door.enter';
      case 'serving':
        return 'door.serving';
      case 'paused':
        return 'door.paused';
      default:
        return 'door.free';
    }
  });

  /** "Bilik 3 · Klinik Ortopedik" in the primary language. */
  protected readonly roomLine = computed(() => {
    const room = this.labels.room(this.store.servicePoint()?.label);
    const station = this.stationName(this.labels.lang());
    return [room, station].filter((part) => !!part).join(' · ') || this.config.servicePointId;
  });

  /** The same line in the other language when it differs. */
  protected readonly roomLineSecondary = computed(() => {
    const room = this.labels.roomSecondary(this.store.servicePoint()?.label);
    const station = this.stationName(this.labels.other());
    const line = [room || this.labels.room(this.store.servicePoint()?.label), station]
      .filter((part) => !!part)
      .join(' · ');
    return line === this.roomLine() ? '' : line;
  });

  protected readonly time = computed(() =>
    new Intl.DateTimeFormat(this.i18n.locale(), {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: TIME_ZONE,
    }).format(this.now()),
  );

  /**
   * Ticket size: about 19 % of the panel width (five Sora digits fit a portrait panel), between
   * 96 px and the design's tv-call-xl of 240 px.
   */
  protected readonly ticketSize = computed(() =>
    Math.max(96, Math.min(240, Math.floor(this.width() * 0.19))),
  );

  constructor() {
    if (this.config.lang) this.i18n.setLang(this.config.lang);
    const clock = setInterval(() => this.now.set(new Date()), 1000);
    this.destroyRef.onDestroy(() => {
      clearInterval(clock);
      this.stop();
    });
    this.start();
  }

  protected measure(): void {
    this.width.set(window.innerWidth);
  }

  private stationName(lang: 'ms' | 'en'): string {
    const station = this.store.station();
    const names = { ...(station ? { ms: station.name, ...(station.name_en ? { en: station.name_en } : {}) } : {}), ...this.store.stationNames() };
    return this.labels.pick(names, lang, lang === 'ms' ? (station?.name ?? '') : '');
  }

  private start(): void {
    this.stop();
    void this.refresh();

    const sp = this.config.servicePointId;
    const connection = this.sse.fetchStream(this.api.doorStreamUrl(sp), {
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
        .pollWhileDown(connection, () => this.api.doorSnapshot(sp), {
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
      this.applySnapshot(await this.api.doorSnapshot(this.config.servicePointId));
    } catch (err) {
      this.error.set(ApiError.from(err));
    }
  }

  private applySnapshot(snapshot: DoorSnapshotView): void {
    this.error.set(null);
    this.store.setSnapshot(snapshot);
  }

  private stop(): void {
    this.subscriptions.unsubscribe();
    this.connection?.close();
    this.connection = undefined;
  }
}
