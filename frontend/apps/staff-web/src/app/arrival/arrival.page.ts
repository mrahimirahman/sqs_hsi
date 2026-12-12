import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError, ArrivalResponse, QueueEntryView, StaffApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { patientName } from '../queue/labels';
import { problemMessage } from '../queue/problem-message';
import { QueueFeed } from '../queue/queue-feed.service';
import { StationQueueStore } from '../queue/queue.store';
import { HisShellComponent } from '../shell/his-shell.component';
import { arrivalCounts, arrivalRows } from './arrivals';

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
      <div class="his-titlerow" hcTitle>
        <h1 class="his-title">
          {{ t('staff.arrive.title') }}
          <span class="his-title__sub">{{ stationId() }} · {{ store.stationName() }}</span>
        </h1>
        <span class="hqs-chip hqs-chip--neutral" data-testid="waiting">{{ t('staff.arrive.waiting', { n: store.counts().waiting ?? 0 }) }}</span>
        <span class="hqs-live conn" [class.hqs-live--limited]="feed.polling()" [attr.data-state]="feed.state()">
          {{ t('staff.conn.' + feed.state()) }}
        </span>
      </div>

      <div class="layout">
        <div class="main">
          <section class="hc-panel">
            <form (ngSubmit)="submit()">
              <label class="hc-panel__bar" for="arrive-code">{{ t('staff.arrive.scan_label') }}</label>
              <div class="hc-panel__body">
                <div class="scan__field">
                  <span class="hqs-icon scan__icon" aria-hidden="true">qr_code_scanner</span>
                  <input
                    #box
                    id="arrive-code"
                    class="his-input scan__input"
                    name="code"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    aria-describedby="arrive-hint"
                    [placeholder]="t('staff.arrive.placeholder')"
                    [ngModel]="code()"
                    (ngModelChange)="code.set($event)"
                    [disabled]="busy()"
                    data-testid="scan-input"
                  />
                  <button type="submit" class="hqs-btn hqs-btn--primary scan__submit" [disabled]="busy() || !code().trim()">{{ t('staff.arrive.submit') }}</button>
                </div>
                <p id="arrive-hint" class="hqs-muted">{{ t('staff.arrive.hint') }}</p>
              </div>
            </form>
          </section>

          @if (result(); as r) {
            <section class="result" [attr.data-kind]="r.kind" data-testid="arrival-result" aria-live="polite">
              <span class="result__icon" aria-hidden="true">
                <span class="hqs-icon">{{ r.kind === 'ok' ? 'check_circle' : r.kind === 'again' ? 'history' : 'error' }}</span>
              </span>
              @if (r.kind === 'error') {
                <div class="result__body">
                  <p class="result__eyebrow">{{ t('staff.arrive.failed') }}</p>
                  <p class="result__message">{{ r.message }}</p>
                </div>
              } @else {
                <div class="result__body">
                  <p class="result__eyebrow">{{ r.kind === 'ok' ? t('staff.arrive.welcome') : t('staff.arrive.again', { time: r.time }) }}</p>
                  <p class="result__ticket hqs-number">{{ r.ticket }}</p>
                  @if (r.name) {
                    <p class="result__name">{{ r.name }}</p>
                  }
                </div>
                <div class="result__side">
                  <p class="result__position">
                    @if (r.ahead === 0) {
                      {{ t('staff.arrive.next') }}
                    } @else if (r.ahead !== null) {
                      {{ t('staff.arrive.ahead', { n: r.ahead, min: r.estimate ?? '—' }) }}
                    }
                  </p>
                  <p class="hqs-muted">{{ t('staff.arrive.sit') }}</p>
                </div>
              }
            </section>
          } @else {
            <section class="result result--idle" data-testid="arrival-idle">
              <span class="result__icon" aria-hidden="true"><span class="hqs-icon">qr_code_2</span></span>
              <p class="result__eyebrow">{{ t('staff.arrive.idle') }}</p>
            </section>
          }

          <section class="hc-panel arrivals" aria-labelledby="arrivals-heading" data-testid="arrivals-list">
            <h2 class="hc-panel__bar" id="arrivals-heading">
              {{ t('staff.arrive.today') }}
              <span class="arrivals__tally">{{ t('staff.arrive.tally', { arrived: arrivalTally().arrived, pending: arrivalTally().pending }) }}</span>
            </h2>
            <div class="his-grid-wrap">
              <table class="his-grid">
                <thead>
                  <tr>
                    <th>{{ t('staff.grid.col.ticket') }}</th>
                    <th>{{ t('staff.grid.col.patient') }}</th>
                    <th>{{ t('staff.grid.col.appointment') }}</th>
                    <th>{{ t('staff.grid.col.status') }}</th>
                    <th>{{ t('staff.grid.col.presence') }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (e of arrivals(); track e.entry_id) {
                    <tr [attr.data-ticket]="e.ticket" [class.is-pending]="!e.arrived_at">
                      <td class="ticket" [attr.data-label]="t('staff.grid.col.ticket')">{{ e.ticket }}</td>
                      <td [attr.data-label]="t('staff.grid.col.patient')"><span class="patient__name">{{ nameOf(e) }}</span></td>
                      <td class="wait" [attr.data-label]="t('staff.grid.col.appointment')">{{ i18n.formatTime(e.appointment_at) || '—' }}</td>
                      <td [attr.data-label]="t('staff.grid.col.status')">
                        <span [class]="'hqs-chip status-' + e.status">{{ t('staff.status.' + e.status) }}</span>
                      </td>
                      <td [attr.data-label]="t('staff.grid.col.presence')">
                        @if (e.arrived_at) {
                          <span class="hqs-chip hqs-chip--success">{{ t('staff.presence.ARRIVED', { time: i18n.formatTime(e.arrived_at) }) }}</span>
                        } @else {
                          <span class="reason">{{ t('staff.presence.NOT_ARRIVED') }}</span>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td class="empty hqs-muted" colspan="5">{{ t('staff.grid.empty') }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside class="hc-panel" [attr.aria-label]="t('staff.arrive.summary')">
          <h2 class="hc-panel__bar">{{ t('staff.arrive.summary') }}</h2>
          <div class="hc-panel__body hc-counts summary">
            @for (c of countKeys; track c) {
              <div class="hc-count" [attr.data-count]="c">
                <span class="hc-count__label">{{ t('staff.counts.' + c) }}</span>
                <span class="hc-count__value">{{ store.counts()[c] ?? 0 }}</span>
              </div>
            }
            <div class="hc-count" data-count="arrived" data-testid="count-arrived">
              <span class="hc-count__label">{{ t('staff.arrive.count.arrived') }}</span>
              <span class="hc-count__value">{{ arrivalTally().arrived }}</span>
            </div>
            <div class="hc-count" data-count="pending" data-testid="count-pending">
              <span class="hc-count__label">{{ t('staff.arrive.count.pending') }}</span>
              <span class="hc-count__value">{{ arrivalTally().pending }}</span>
            </div>
          </div>
        </aside>
      </div>
    </app-his-shell>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr);
      gap: 12px;
      align-items: start;
    }
    .main {
      display: grid;
      gap: 12px;
    }
    .summary {
      display: grid;
    }
    .summary .hc-count__label {
      flex: 1;
    }
    .summary .hc-count[data-count='arrived'] .hc-count__label {
      background: #c9e7b5;
    }
    .summary .hc-count[data-count='pending'] .hc-count__label {
      background: #e6e6e6;
    }
    .arrivals__tally {
      margin-left: auto;
      font-weight: 400;
    }
    .arrivals .his-grid tbody tr.is-pending td {
      color: #555;
    }
    .scan__field {
      position: relative;
      display: flex;
      gap: 8px;
    }
    .scan__icon {
      position: absolute;
      left: 10px;
      top: 10px;
      color: #4a7bd8;
      pointer-events: none;
    }
    .scan__input {
      flex: 1;
      min-width: 0;
      height: 44px;
      padding-left: 40px;
      border: 2px solid #4a7bd8;
      font-size: 18px;
    }
    .scan__submit {
      min-height: 44px;
    }
    .result {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      min-height: 180px;
      padding: 16px;
      border: 2px solid #5a9e3a;
      border-radius: 4px;
      background: #f1f9ec;
    }
    .result__icon {
      font-size: 40px;
      color: #3d7a22;
    }
    .result__body {
      flex: 1;
      display: grid;
      gap: 4px;
    }
    .result__side {
      display: grid;
      gap: 4px;
      max-width: 32ch;
      text-align: right;
    }
    .result__eyebrow,
    .result__name,
    .result__position {
      font-size: 18px;
      font-weight: 700;
    }
    .result__ticket {
      font-size: 64px;
      line-height: 1.1;
    }
    .result__name {
      color: #2c3fd1;
      text-transform: uppercase;
    }
    .result__message {
      font-size: 20px;
      color: #a3261b;
    }
    .result[data-kind='again'] {
      border-color: #d9a66a;
      background: #fdf4e7;
    }
    .result[data-kind='again'] .result__icon {
      color: #b06a12;
    }
    .result[data-kind='error'] {
      border-color: #d0473a;
      background: #fcecea;
    }
    .result[data-kind='error'] .result__icon {
      color: #d0473a;
    }
    .result--idle {
      flex-direction: column;
      justify-content: center;
      border: 2px dashed #c8c8c8;
      background: #fafafa;
      color: #666;
    }
    .result--idle .result__icon {
      color: #999;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: 1fr;
      }
      .result__side {
        text-align: left;
      }
      .result__ticket {
        font-size: 48px;
      }
    }
  `,
})
export class ArrivalPage {
  protected readonly feed = inject(QueueFeed);
  protected readonly store = inject(StationQueueStore);
  private readonly api = inject(StaffApi);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly stationId = input.required<string>();

  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  protected readonly code = signal('');
  protected readonly busy = signal(false);
  protected readonly result = signal<Result | null>(null);
  protected readonly hasResult = computed(() => this.result() !== null);
  protected readonly countKeys = ['waiting', 'called', 'done', 'priority'] as const;
  /** "Ketibaan hari ini": arrived first (latest on top), then the rest by appointment. */
  protected readonly arrivals = computed(() => arrivalRows(this.store.entries(), this.store.recentDone()));
  protected readonly arrivalTally = computed(() => arrivalCounts(this.arrivals()));
  private clearTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      this.feed.start(this.stationId());
      this.result.set(null);
    });
    // keep the scanner's keystrokes landing in the box: a wedge scanner only types where the caret is. After render,
    // because the shell projects the page body through a template outlet, so the box joins the DOM late.
    afterRenderEffect(() => {
      if (!this.busy()) this.box()?.nativeElement.focus();
    });
  }

  /** The counter screen faces the patient too, so the masked name comes first. */
  protected nameOf(e: QueueEntryView): string {
    return e.patient?.masked_name || patientName(e);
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
