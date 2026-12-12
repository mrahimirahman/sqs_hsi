import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import { ApiError, PublicVisitsApi, stationName } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { SseClient, SseConnection } from '@hqs/sse';
import { ToastService } from '@hqs/ui';
import { Subscription } from 'rxjs';
import { LocationCheckinComponent } from '../location-checkin/location-checkin.component';
import { CalledScreenComponent } from './called-screen.component';
import { CompanionShareComponent } from './companion-share.component';
import { DoneSummaryComponent } from './done-summary.component';
import { FamilySwitcherComponent } from './family-switcher.component';
import { ReminderOptInComponent } from './reminder-opt-in.component';
import { TrackerHeaderComponent } from './tracker-header.component';
import { TRACKER_EVENTS, TrackerStore } from './tracker.store';
import { WaitingCardComponent } from './waiting-card.component';

/** Snapshot refresh interval while the event stream is down. */
export const POLL_INTERVAL_MS = 10_000;

/**
 * `/t/:token`. Loads the snapshot, listens to the tracker stream and polls every 10 s while the
 * stream is down. All rendering decisions come from `TrackerStore.view()`.
 */
@Component({
  selector: 'app-tracker-page',
  imports: [
    TrackerHeaderComponent,
    WaitingCardComponent,
    CalledScreenComponent,
    DoneSummaryComponent,
    ReminderOptInComponent,
    LocationCheckinComponent,
    CompanionShareComponent,
    FamilySwitcherComponent,
  ],
  providers: [TrackerStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-tracker-header [ticket]="store.visit()?.ticket">
      @if (store.view() === 'done') {
        <span class="hqs-chip hqs-chip--success done-chip">
          <span class="hqs-icon" aria-hidden="true">check_circle</span>
          {{ t('journey.status.DONE') }}
        </span>
      } @else if (store.view() !== 'expired') {
        <span class="conn" role="status" [attr.data-state]="connectionState()">
          <span class="dot" aria-hidden="true"></span>
          @if (connectionState() === 'polling') {
            {{ t('tracker.conn.limited') }} ·
          }
          {{ t('tracker.conn.' + connectionState()) }}
        </span>
      }
    </app-tracker-header>

    <main class="content">
      @if (store.isCompanion() && store.view() !== 'expired') {
        <div class="companion-banner" role="status" data-testid="companion-banner">
          <span class="hqs-icon" aria-hidden="true">visibility</span>
          <span>
            <strong>{{ t('companion.banner') }}</strong>
            <span class="companion-banner__hint">{{ t('companion.banner.hint') }}</span>
          </span>
        </div>
      }
      @if (store.visit()?.group; as g) {
        <!-- REQ-62: one phone, the family's tickets; a companion link never gets the group -->
        @if (g.size > 1 && !store.isCompanion() && store.view() !== 'expired') {
          <app-family-switcher [group]="g" [token]="token" />
        }
      }
      @switch (store.view()) {
        @case ('loading') {
          <div
            class="loading"
            aria-busy="true"
            [attr.aria-label]="t('common.loading')"
            data-testid="skeleton"
          >
            <section class="hqs-card skeleton" aria-hidden="true">
              <div class="sk-stack">
                <div class="hqs-skeleton" style="height: 28px; width: 83%"></div>
                <div class="hqs-skeleton" style="height: 28px; width: 50%"></div>
              </div>
              <div class="sk-tiles">
                <div class="sk-box">
                  <div class="hqs-skeleton" style="height: 36px; width: 48px"></div>
                  <div class="hqs-skeleton" style="height: 20px; width: 80px"></div>
                </div>
                <div class="sk-box">
                  <div class="hqs-skeleton" style="height: 36px; width: 96px"></div>
                  <div class="hqs-skeleton" style="height: 20px; width: 112px; max-width: 100%"></div>
                </div>
              </div>
              <div class="sk-rule">
                <div class="hqs-skeleton" style="height: 20px; width: 192px; max-width: 100%"></div>
              </div>
              <div class="sk-box">
                <div class="hqs-skeleton" style="height: 20px"></div>
                <div class="hqs-skeleton" style="height: 20px; width: 66%"></div>
              </div>
            </section>
            <section class="hqs-card skeleton">
              <h2 class="sk-title">{{ t('tracker.journey') }}</h2>
              @for (w of skeletonSteps; track $index) {
                <div class="sk-step" aria-hidden="true">
                  <div class="hqs-skeleton sk-dot"></div>
                  <div class="hqs-skeleton sk-line" [style.width.px]="w"></div>
                </div>
              }
            </section>
            <p class="hqs-muted sk-status">{{ t('tracker.loading_status') }}</p>
          </div>
        }
        @case ('expired') {
          <section class="hqs-card message">
            <span class="message__icon" aria-hidden="true"><span class="hqs-icon">link_off</span></span>
            @if (store.revoked()) {
              <h2>{{ t('companion.revoked.title') }}</h2>
              <p class="hqs-muted">{{ t('companion.revoked.body') }}</p>
            } @else {
              <h2>{{ t('tracker.expired.title') }}</h2>
              <p class="hqs-muted">{{ t('tracker.expired.body') }}</p>
            }
          </section>
        }
        @case ('error') {
          <section class="hqs-card message">
            <span class="message__icon message__icon--danger" aria-hidden="true">
              <span class="hqs-icon">error</span>
            </span>
            <h2>{{ t('tracker.error.title') }}</h2>
            <p class="hqs-muted">{{ errorText() }}</p>
            <button type="button" class="hqs-btn hqs-btn--secondary" (click)="retry()">
              <span class="hqs-icon" aria-hidden="true">refresh</span>
              {{ t('common.retry') }}
            </button>
          </section>
        }
        @case ('done') {
          <app-done-summary [visit]="store.visit()!" [done]="store.done()" [readOnly]="store.isCompanion()" />
          @if (!store.isCompanion()) {
            <app-reminder-opt-in [token]="token" />
          }
        }
        @default {
          @if (store.visit()?.status === 'PLANNED' && !store.isCompanion()) {
            <!-- API-P18: not yet checked in; offered while the window is open and the switch is on -->
            <app-location-checkin [token]="token" />
          }
          <app-waiting-card
            [visit]="store.visit()!"
            [calledBanner]="store.isCalled()"
            [servicePoint]="store.servicePointLabel()"
            [notifyState]="pushState()"
            (notify)="enableNotifications()"
          />
          @if (store.view() === 'waiting' && !store.isCompanion()) {
            <app-reminder-opt-in [token]="token" />
            <!-- API-P19: a read-only link for a family member -->
            <app-companion-share [token]="token" />
          }
        }
      }
    </main>

    @if (store.view() === 'called') {
      <app-called-screen
        [ticket]="store.visit()!.ticket"
        [servicePoint]="store.servicePointLabel()"
        [station]="calledStationName()"
        [companion]="store.isCompanion()"
        (proceed)="onMyWay()"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      min-height: 100dvh;
      background: var(--hqs-bg);
    }
    .content {
      max-width: 560px;
      margin: 0 auto;
      padding: var(--hqs-space-lg) var(--hqs-gutter);
      display: grid;
      gap: var(--hqs-space-md);
    }

    /* Connection chip on the navy header: Langsung (green dot) / Mod terhad (amber) */
    .conn {
      display: inline-flex;
      align-items: center;
      gap: var(--hqs-space-xs);
      min-height: 36px;
      padding: 0 var(--hqs-space-md);
      border-radius: var(--hqs-radius-pill);
      background: var(--hqs-navy-card);
      border: 1px solid var(--hqs-navy-line);
      color: var(--hqs-on-dark);
      font-size: 16px;
      font-weight: 600;
      line-height: 1.3;
    }
    .dot {
      flex: none;
      width: 10px;
      height: 10px;
      border-radius: var(--hqs-radius-pill);
      background: var(--hqs-navy-line-strong);
    }
    .conn[data-state='live'] .dot {
      background: var(--hqs-success);
    }
    .conn[data-state='polling'] {
      border-color: var(--hqs-attention);
    }
    .conn[data-state='polling'] .dot {
      background: var(--hqs-attention);
    }
    .companion-banner {
      display: flex;
      align-items: flex-start;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-md);
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-teal-soft);
      color: var(--hqs-on-teal-soft);
      font-size: 16px;
      line-height: 24px;
    }
    .companion-banner > span:last-child {
      display: grid;
      gap: 2px;
    }
    .companion-banner .hqs-icon {
      flex: none;
      font-size: 22px;
      margin-top: 1px;
    }
    @media (min-width: 768px) {
      .companion-banner {
        grid-column: 1 / -1;
      }
    }
    .done-chip {
      height: auto;
      min-height: 36px;
      padding: 0 var(--hqs-space-md);
      font-size: 16px;
    }

    /* Skeleton (I1.4) */
    .loading {
      display: grid;
      gap: var(--hqs-space-md);
    }
    .skeleton {
      display: grid;
      gap: var(--hqs-space-md);
      padding: var(--hqs-space-lg);
    }
    .sk-stack {
      display: grid;
      gap: var(--hqs-space-xs);
    }
    .sk-tiles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--hqs-space-sm);
    }
    .sk-box {
      display: grid;
      gap: var(--hqs-space-xs);
      padding: var(--hqs-space-md);
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
    }
    .sk-rule {
      padding: var(--hqs-space-sm) 0;
      border-top: 1px solid var(--hqs-line);
      border-bottom: 1px solid var(--hqs-line);
    }
    .sk-title {
      font-size: 20px;
      font-weight: 600;
      line-height: 28px;
    }
    .sk-step {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-sm);
    }
    .sk-dot {
      flex: none;
      width: 28px;
      height: 28px;
      border-radius: var(--hqs-radius-pill);
    }
    .sk-line {
      height: 20px;
      max-width: 100%;
    }
    .sk-status {
      text-align: center;
    }

    /* Expired / error */
    .message {
      display: grid;
      gap: var(--hqs-space-sm);
      justify-items: start;
      padding: var(--hqs-space-lg);
    }
    .message__icon {
      width: 48px;
      height: 48px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--hqs-radius);
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
      color: var(--hqs-muted);
      font-size: 22px;
    }
    .message__icon--danger {
      background: var(--hqs-danger-bg);
      border-color: transparent;
      color: var(--hqs-danger);
    }
    .message h2 {
      font-size: 22px;
      font-weight: 700;
      line-height: 30px;
    }

    /* Tablet and desktop (R1): two balanced columns, 24px margins */
    @media (min-width: 768px) {
      .content {
        max-width: 1040px;
        padding: var(--hqs-space-lg);
        gap: var(--hqs-space-lg);
      }
      .loading {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: start;
        gap: var(--hqs-space-lg);
      }
      .sk-status {
        grid-column: 1 / -1;
      }
      .message {
        width: 100%;
        max-width: 560px;
        justify-self: center;
      }
    }
  `,
})
export class TrackerPage {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(PublicVisitsApi);
  private readonly sse = inject(SseClient);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly t = this.i18n.t;
  readonly store = inject(TrackerStore);

  /** Placeholder line widths of the loading journey (I1.4). */
  protected readonly skeletonSteps = [224, 192, 208];

  /** Absent outside a service-worker build (dev server, unit tests): the button then explains that push is unavailable. */
  private readonly swPush = inject(SwPush, { optional: true });
  /** Web Push on this browser (API-P07): off until the patient asks, on once the subscription is registered. */
  protected readonly pushState = signal<'off' | 'busy' | 'on'>('off');
  protected token = '';
  private connection: SseConnection | undefined;
  private subscriptions = new Subscription();
  private readonly connectionSignal = signal<SseConnection | undefined>(undefined);

  protected readonly connectionState = computed(
    () => this.connectionSignal()?.state() ?? 'closed',
  );

  protected readonly calledStationName = computed(
    () =>
      this.i18n.pick(this.store.called()?.station_name) ||
      stationName(this.store.visit()?.current?.station, this.i18n.lang()) ||
      '',
  );

  protected readonly errorText = computed(() => {
    const err = this.store.error();
    if (!err) return '';
    if (err.status === 0) return this.t('common.error.network');
    return err.problem.detail || err.problem.title || this.t('common.error.generic');
  });

  constructor() {
    this.route.paramMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => this.start(params.get('token') ?? ''));
    this.destroyRef.onDestroy(() => this.stop());
    this.detectExistingSubscription();
  }

  protected retry(): void {
    this.start(this.token);
  }

  protected onMyWay(): void {
    this.store.acknowledgeCall();
    // a companion only closes the screen; the patient answers for themselves
    if (this.store.isCompanion()) return;
    this.toast.show(
      this.t('tracker.called.ack_toast', { service_point: this.store.servicePointLabel() }),
    );
  }

  /** API-P07 (REQ-36): ask the browser for a push subscription and register it for this visit. */
  protected async enableNotifications(): Promise<void> {
    if (this.pushState() !== 'off') return;
    if (!this.swPush?.isEnabled || typeof Notification === 'undefined') {
      this.toast.show(this.t('push.unsupported'));
      return;
    }
    this.pushState.set('busy');
    try {
      const cfg = await this.api.pushConfig();
      if (!cfg.enabled) {
        this.toast.show(this.t('push.unsupported'));
        this.pushState.set('off');
        return;
      }
      const sub = await this.swPush.requestSubscription({ serverPublicKey: cfg.vapid_public_key });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.['p256dh'] || !json.keys?.['auth']) throw new Error('subscription without keys');
      await this.api.subscribePush(this.token, {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys['p256dh'], auth: json.keys['auth'] },
        language: this.i18n.lang(),
      });
      this.pushState.set('on');
      this.toast.show(this.t('push.on'));
    } catch (e) {
      this.pushState.set('off');
      const denied = typeof Notification !== 'undefined' && Notification.permission === 'denied';
      this.toast.show(this.t(denied ? 'push.denied' : 'push.error'));
    }
  }

  /** A browser that already holds a subscription shows the button as on. */
  private detectExistingSubscription(): void {
    if (!this.swPush?.isEnabled) return;
    this.swPush.subscription.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((sub) => {
      if (sub && this.pushState() === 'off') this.pushState.set('on');
    });
  }

  private start(token: string): void {
    this.stop();
    this.token = token;
    this.store.reset();
    if (!token) return;

    void this.refresh();

    const connection = this.sse.eventSource(this.api.streamUrl(token), {
      eventTypes: TRACKER_EVENTS,
    });
    this.connection = connection;
    this.connectionSignal.set(connection);

    this.subscriptions = new Subscription();
    this.subscriptions.add(
      connection.events$.subscribe((event) => {
        if (this.store.apply(event) === 'refresh') void this.refresh();
        this.stopIfFinished();
      }),
    );
    this.subscriptions.add(
      this.sse
        .pollWhileDown(connection, () => this.api.getVisit(token), {
          intervalMs: POLL_INTERVAL_MS,
          onError: (err) => this.onError(err),
        })
        .subscribe((visit) => {
          this.store.setVisit(visit);
          this.stopIfFinished();
        }),
    );
  }

  private async refresh(): Promise<void> {
    const token = this.token;
    try {
      const visit = await this.api.getVisit(token);
      if (token !== this.token) return;
      this.store.setVisit(visit);
      this.stopIfFinished();
    } catch (err) {
      if (token === this.token) this.onError(err);
    }
  }

  private onError(err: unknown): void {
    const apiError = ApiError.from(err);
    this.store.setError(apiError);
    if (this.store.expired()) this.stop();
  }

  /** Nothing more will arrive once the visit is complete; release the stream. */
  private stopIfFinished(): void {
    if (this.store.isDone()) this.stop();
  }

  private stop(): void {
    this.subscriptions.unsubscribe();
    this.connection?.close();
    this.connection = undefined;
  }
}
