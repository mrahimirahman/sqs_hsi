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
import { ApiError, PublicVisitsApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { SseClient, SseConnection } from '@hqs/sse';
import { ToastService } from '@hqs/ui';
import { Subscription } from 'rxjs';
import { CalledScreenComponent } from './called-screen.component';
import { DoneSummaryComponent } from './done-summary.component';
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
  ],
  providers: [TrackerStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-tracker-header [ticket]="store.visit()?.ticket">
      @if (store.view() !== 'done' && store.view() !== 'expired') {
        <span class="conn" [attr.data-state]="connectionState()">
          <span class="dot" aria-hidden="true"></span>
          {{ t('tracker.conn.' + connectionState()) }}
        </span>
      }
    </app-tracker-header>

    <main class="content">
      @switch (store.view()) {
        @case ('loading') {
          <section class="hqs-card skeleton" aria-busy="true" [attr.aria-label]="t('common.loading')" data-testid="skeleton">
            <div class="hqs-skeleton" style="height: 22px; width: 60%"></div>
            <div class="hqs-tiles">
              <div class="hqs-skeleton" style="height: 72px"></div>
              <div class="hqs-skeleton" style="height: 72px"></div>
            </div>
            <div class="hqs-skeleton" style="height: 16px; width: 40%"></div>
          </section>
        }
        @case ('expired') {
          <section class="hqs-card message">
            <h2>{{ t('tracker.expired.title') }}</h2>
            <p class="hqs-muted">{{ t('tracker.expired.body') }}</p>
          </section>
        }
        @case ('error') {
          <section class="hqs-card message">
            <h2>{{ t('tracker.error.title') }}</h2>
            <p class="hqs-muted">{{ errorText() }}</p>
            <button type="button" class="hqs-btn hqs-btn--secondary" (click)="retry()">
              {{ t('common.retry') }}
            </button>
          </section>
        }
        @case ('done') {
          <app-done-summary [visit]="store.visit()!" [done]="store.done()" />
        }
        @default {
          <app-waiting-card
            [visit]="store.visit()!"
            [calledBanner]="store.isCalled()"
            [servicePoint]="store.servicePointLabel()"
            (notify)="enableNotifications()"
          />
        }
      }
    </main>

    @if (store.view() === 'called') {
      <app-called-screen
        [ticket]="store.visit()!.ticket"
        [servicePoint]="store.servicePointLabel()"
        [station]="calledStationName()"
        (proceed)="onMyWay()"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      max-width: 560px;
      margin: 0 auto;
    }
    .content {
      padding: 12px var(--hqs-gutter) 24px;
      display: grid;
      gap: 12px;
    }
    .skeleton {
      display: grid;
      gap: 12px;
    }
    @media (min-width: 900px) {
      :host {
        max-width: 760px;
        padding-top: 16px;
      }
      .content {
        padding: 16px 24px 32px;
        gap: 16px;
      }
    }
    .message {
      display: grid;
      gap: 8px;
      justify-items: start;
    }
    .message h2 {
      font-size: 20px;
      font-weight: 700;
    }
    .conn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 500;
      color: var(--hqs-on-dark-muted);
      white-space: nowrap;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: #9ca3af;
    }
    .conn[data-state='live'] .dot {
      background: #34d399;
    }
    .conn[data-state='polling'] .dot {
      background: #fbbf24;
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

  private token = '';
  private connection: SseConnection | undefined;
  private subscriptions = new Subscription();
  private readonly connectionSignal = signal<SseConnection | undefined>(undefined);

  protected readonly connectionState = computed(
    () => this.connectionSignal()?.state() ?? 'closed',
  );

  protected readonly calledStationName = computed(
    () =>
      this.i18n.pick(this.store.called()?.station_name) ||
      this.store.visit()?.current?.station?.name ||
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
  }

  protected retry(): void {
    this.start(this.token);
  }

  protected onMyWay(): void {
    this.store.acknowledgeCall();
    this.toast.show(
      this.t('tracker.called.ack_toast', { service_point: this.store.servicePointLabel() }),
    );
  }

  protected enableNotifications(): void {
    this.toast.show(this.t('tracker.notify.toast'));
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
