import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError, ArrivalResponse, StaffApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { patientName } from '../queue/labels';
import { problemMessage } from '../queue/problem-message';
import { QueueFeed } from '../queue/queue-feed.service';
import { StationQueueStore } from '../queue/queue.store';
import { HisShellComponent } from '../shell/his-shell.component';

type Result =
  | { kind: 'ok' | 'again'; ticket: string; name: string; ahead: number | null; estimate: number | null; time: string }
  | { kind: 'error'; message: string };

/**
 * `/arrive/:stationId` (SCR-21, REQ-43): the clinic counter's arrival screen. A USB QR scanner on the counter PC types
 * the slip QR (the tracker URL) into the focused box and sends Enter; staff may type a ticket number instead. The
 * patient sees a large confirmation with their place in the queue, then the box clears for the next scan.
 */
@Component({
  selector: 'app-arrival-page',
  imports: [FormsModule, HisShellComponent],
  providers: [StationQueueStore, QueueFeed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-his-shell [department]="store.stationName()">
      <div class="his-titlerow">
        <h1 class="his-title">
          {{ t('staff.arrive.title') }}
          <span class="his-title__sub">{{ stationId() }} · {{ store.stationName() }}</span>
        </h1>
        <span class="hqs-chip hqs-chip--neutral" data-testid="waiting">{{ t('staff.arrive.waiting', { n: store.counts().waiting ?? 0 }) }}</span>
      </div>

      <div class="layout">
        <section class="hqs-card scan">
          <p class="hqs-muted">{{ t('staff.arrive.hint') }}</p>
          <form class="scan__form" (ngSubmit)="submit()">
            <input
              #box
              class="his-input scan__input"
              name="code"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              [placeholder]="t('staff.arrive.placeholder')"
              [ngModel]="code()"
              (ngModelChange)="code.set($event)"
              [disabled]="busy()"
              data-testid="scan-input"
            />
            <button type="submit" class="his-btn his-btn--blue" [disabled]="busy() || !code().trim()">{{ t('staff.arrive.submit') }}</button>
          </form>
        </section>

        @if (result(); as r) {
          <section class="hqs-card result" [attr.data-kind]="r.kind" data-testid="arrival-result" aria-live="polite">
            @if (r.kind === 'error') {
              <p class="result__eyebrow">{{ t('staff.arrive.failed') }}</p>
              <p class="result__message">{{ r.message }}</p>
            } @else {
              <p class="result__eyebrow">{{ r.kind === 'ok' ? t('staff.arrive.welcome') : t('staff.arrive.again', { time: r.time }) }}</p>
              <p class="result__ticket">{{ r.ticket }}</p>
              @if (r.name) {
                <p class="result__name">{{ r.name }}</p>
              }
              <p class="result__position">
                @if (r.ahead === 0) {
                  {{ t('staff.arrive.next') }}
                } @else if (r.ahead !== null) {
                  {{ t('staff.arrive.ahead', { n: r.ahead, min: r.estimate ?? '—' }) }}
                }
              </p>
              <p class="result__sit">{{ t('staff.arrive.sit') }}</p>
            }
          </section>
        } @else {
          <section class="hqs-card result result--idle" data-testid="arrival-idle">
            <p class="result__eyebrow">{{ t('staff.arrive.idle') }}</p>
            <svg class="result__qr" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 3h7v7H3zM5 5v3h3V5zM14 3h7v7h-7zm2 2v3h3V5zM3 14h7v7H3zm2 2v3h3v-3zM14 14h3v3h-3zm4 0h3v3h-3zm-4 4h3v3h-3zm4 0h3v3h-3z" />
            </svg>
          </section>
        }
      </div>
    </app-his-shell>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(280px, 420px) minmax(0, 1fr);
      gap: 14px;
      align-items: start;
    }
    .scan {
      display: grid;
      gap: 12px;
      padding: 16px;
    }
    .scan__form {
      display: grid;
      gap: 10px;
    }
    .scan__input {
      font-size: 20px;
      padding: 14px 12px;
    }
    .result {
      min-height: 320px;
      display: grid;
      align-content: center;
      justify-items: center;
      text-align: center;
      gap: 8px;
      padding: 28px;
      border-top: 6px solid #0f766e;
    }
    .result--idle {
      border-top-color: #cbd5e1;
      color: #64748b;
    }
    .result[data-kind='again'] {
      border-top-color: #b45309;
    }
    .result[data-kind='error'] {
      border-top-color: #b91c1c;
    }
    .result__eyebrow {
      font-size: 18px;
      font-weight: 600;
      color: #0f2a3d;
      margin: 0;
    }
    .result__ticket {
      font-size: 96px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: 0.02em;
      color: #0f766e;
      margin: 4px 0;
      font-variant-numeric: tabular-nums;
    }
    .result[data-kind='again'] .result__ticket {
      color: #b45309;
    }
    .result__name {
      font-size: 22px;
      color: #14232f;
      margin: 0;
    }
    .result__position {
      font-size: 20px;
      color: #42525e;
      margin: 0;
    }
    .result__sit {
      font-size: 16px;
      color: #64748b;
      margin: 8px 0 0;
    }
    .result__message {
      font-size: 24px;
      color: #b91c1c;
      margin: 0;
      max-width: 36ch;
    }
    .result__qr {
      width: 96px;
      height: 96px;
      fill: currentColor;
      opacity: 0.5;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: 1fr;
      }
      .result__ticket {
        font-size: 64px;
      }
    }
  `,
})
export class ArrivalPage {
  protected readonly feed = inject(QueueFeed);
  protected readonly store = inject(StationQueueStore);
  private readonly api = inject(StaffApi);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly stationId = input.required<string>();

  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  protected readonly code = signal('');
  protected readonly busy = signal(false);
  protected readonly result = signal<Result | null>(null);
  protected readonly hasResult = computed(() => this.result() !== null);
  private clearTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      this.feed.start(this.stationId());
      this.result.set(null);
    });
    effect(() => {
      // keep the scanner's keystrokes landing in the box: a wedge scanner only types where the caret is
      if (!this.busy()) this.box()?.nativeElement.focus();
    });
  }

  protected async submit(): Promise<void> {
    const payload = this.code().trim();
    if (!payload || this.busy()) return;
    this.busy.set(true);
    try {
      const res = await this.api.arrive(this.stationId(), payload);
      this.show(res);
      this.store.upsert(res.entry);
      this.feed.scheduleRefresh();
      if (res.first_arrival) this.toast.show(this.t('staff.arrive.toast', { ticket: res.entry.ticket }));
    } catch (e) {
      this.result.set({ kind: 'error', message: this.errorMessage(e) });
    } finally {
      this.code.set('');
      this.busy.set(false);
      this.armClear();
    }
  }

  private show(res: ArrivalResponse): void {
    const p = res.position;
    this.result.set({
      kind: res.first_arrival ? 'ok' : 'again',
      ticket: res.entry.ticket,
      name: res.entry.patient?.masked_name || patientName(res.entry),
      ahead: typeof p?.ahead === 'number' ? p.ahead : null,
      estimate: typeof p?.estimate_min === 'number' ? p.estimate_min : null,
      time: this.i18n.formatTime(res.arrived_at ?? res.entry.arrived_at) || '',
    });
  }

  private errorMessage(e: unknown): string {
    if (e instanceof ApiError) {
      switch (e.code) {
        case 'NOT_AT_STATION':
        case 'NOT_CHECKED_IN':
        case 'VISIT_COMPLETED':
          return this.t(`staff.arrive.error.${e.code}`, { detail: e.problem.detail ?? '' });
        case 'TOKEN_EXPIRED':
          return this.t('staff.arrive.error.TOKEN_EXPIRED');
        case 'NOT_FOUND':
          return this.t('staff.arrive.error.NOT_FOUND');
        default:
          return problemMessage(e, this.t);
      }
    }
    return this.t('common.error.network');
  }

  /** The confirmation stays long enough for the patient to read it, then the screen is ready for the next scan. */
  private armClear(): void {
    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.clearTimer = setTimeout(() => this.result.set(null), 8000);
  }
}
