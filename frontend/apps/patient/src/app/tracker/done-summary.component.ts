import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { TrackerDoneEvent, VisitView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';

interface SummaryRow {
  station: string;
  start: string;
  end: string;
  minutes: number | null;
}

/** "Visit complete" (SQS HSI P5): per-station times, total minutes, a 1–5 face rating (I2.4) and the expiry note. */
@Component({
  selector: 'app-done-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card summary">
      <div class="head">
        <h2 class="title">{{ t('tracker.done.title') }}</h2>
        <p class="hqs-muted">{{ t('tracker.done.subtitle', { hospital: t('common.hospital') }) }}</p>
      </div>
      @if (totalMin() !== null) {
        <div class="total-row">
          <span class="hqs-muted">{{ t('tracker.done.total_label') }}</span>
          <p class="total">{{ t('tracker.done.total', { n: totalMin() }) }}</p>
        </div>
      }

      @if (rows().length) {
        <table class="times">
          <tbody>
            @for (row of rows(); track $index) {
              <tr>
                <td>
                  <span class="station">
                    <span class="hqs-icon tick" aria-hidden="true">check_circle</span>
                    <span>{{ row.station }}</span>
                  </span>
                </td>
                <td class="span hqs-muted">
                  @if (row.start) {
                    {{ row.start }}@if (row.end) {–{{ row.end }}}
                  }
                </td>
                <td class="mins">
                  @if (row.minutes !== null) {
                    {{ t('tracker.done.minutes', { n: row.minutes }) }}
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>

    @if (!readOnly()) {
    <section class="hqs-card rating" data-testid="rating">
      <h3 class="subtitle">{{ t('tracker.done.rate') }}</h3>
      @if (rating(); as chosen) {
        <div class="thanks">
          <span class="hqs-icon thanks__icon" aria-hidden="true">{{ faces[chosen - 1] }}</span>
          <p>{{ t('tracker.done.thanks') }}</p>
        </div>
      } @else {
        <div class="faces" role="group" [attr.aria-label]="t('tracker.done.rate')">
          @for (n of [1, 2, 3, 4, 5]; track n) {
            <button
              type="button"
              class="face"
              [attr.aria-label]="n + ' · ' + t('tracker.done.face.' + n)"
              (click)="rate(n)"
            >
              <span class="hqs-icon face__icon" aria-hidden="true">{{ faces[n - 1] }}</span>
              <span class="face__n">{{ n }}</span>
            </button>
          }
        </div>
        <p class="hqs-muted hint">{{ t('tracker.done.rate_hint') }}</p>
      }
    </section>
    }

    <p class="hqs-muted expires">{{ t('tracker.done.expires') }}</p>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--hqs-space-md);
      align-items: start;
    }
    .summary,
    .rating {
      display: grid;
      gap: var(--hqs-space-md);
      padding: var(--hqs-space-lg);
    }
    .head {
      display: grid;
      gap: var(--hqs-space-xs);
    }
    .title {
      font-size: 28px;
      font-weight: 700;
      line-height: 36px;
      letter-spacing: -0.01em;
    }
    .total-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--hqs-space-xs) var(--hqs-space-md);
      padding: var(--hqs-space-sm) var(--hqs-space-md);
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
    }
    .total {
      font-size: 20px;
      font-weight: 600;
      line-height: 28px;
      font-variant-numeric: tabular-nums;
      color: var(--hqs-text);
    }
    .times {
      width: 100%;
      border-collapse: collapse;
      font-size: 16px;
      border-top: 1px solid var(--hqs-line);
    }
    .times td {
      padding: var(--hqs-space-sm) 0 0;
      vertical-align: middle;
    }
    .times td.span,
    .times td.mins {
      padding-left: var(--hqs-space-sm);
      white-space: nowrap;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .times td.mins {
      font-weight: 600;
    }
    .station {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-xs);
      color: var(--hqs-text);
    }
    .tick {
      flex: none;
      font-size: 20px;
      color: var(--hqs-success);
    }
    .subtitle {
      font-size: 20px;
      font-weight: 600;
      line-height: 28px;
      text-wrap: balance;
    }

    /* Feedback faces 1-5 (I2.4) */
    .faces {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: var(--hqs-space-xs);
    }
    .face {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--hqs-space-micro);
      min-height: 64px;
      padding: var(--hqs-space-xs) 0;
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      background: var(--hqs-bg);
      color: var(--hqs-muted);
      cursor: pointer;
      transition:
        background-color var(--hqs-ease-state),
        border-color var(--hqs-ease-state),
        color var(--hqs-ease-state),
        transform var(--hqs-ease-state);
      -webkit-tap-highlight-color: transparent;
    }
    .face:hover {
      border-color: var(--hqs-teal);
      color: var(--hqs-teal);
      background: var(--hqs-teal-soft);
    }
    .face:active {
      transform: scale(0.98);
    }
    .face:focus-visible {
      outline: 3px solid var(--hqs-teal);
      outline-offset: 2px;
    }
    .face__icon {
      font-size: 28px;
    }
    .face__n {
      font-size: 16px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--hqs-text);
    }
    .hint {
      font-size: 16px;
    }
    .thanks {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-xs);
      padding: var(--hqs-space-sm);
      border-radius: var(--hqs-radius);
      background: var(--hqs-teal-soft);
      border: 1px solid var(--hqs-line);
      color: var(--hqs-on-teal-soft);
      font-size: 16px;
      animation: surface-enter 220ms var(--hqs-ease-enter);
    }
    .thanks__icon {
      flex: none;
      font-size: 24px;
      color: var(--hqs-teal);
    }
    .expires {
      text-align: center;
      font-size: 16px;
      padding: var(--hqs-space-xs) 0;
    }
    @media (min-width: 768px) {
      :host {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--hqs-space-lg);
      }
      .expires {
        grid-column: 1 / -1;
      }
    }
    @keyframes surface-enter {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .face {
        transition: none;
      }
      .face:active {
        transform: none;
      }
      .thanks {
        animation: none;
      }
    }
  `,
})
export class DoneSummaryComponent {
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly t = this.i18n.t;

  readonly visit = input.required<VisitView>();
  readonly done = input<TrackerDoneEvent | null>(null);
  /** A companion follows the visit read-only: no rating (API-P11 is the patient's). */
  readonly readOnly = input(false);

  protected readonly rating = signal<number | null>(null);

  /** Material Symbols faces for ratings 1 to 5. */
  protected readonly faces = [
    'sentiment_very_dissatisfied',
    'sentiment_dissatisfied',
    'sentiment_neutral',
    'sentiment_satisfied',
    'sentiment_very_satisfied',
  ];

  protected readonly totalMin = computed(
    () => this.done()?.total_min ?? this.visit().summary?.total_min ?? null,
  );

  /** Prefer the event's summary; otherwise derive from the journey's started/ended timestamps. */
  protected readonly rows = computed<SummaryRow[]>(() => {
    const fromEvent = this.done()?.summary;
    if (fromEvent?.length) {
      return fromEvent.map((row) => this.row(row.station, row.start, row.end));
    }
    return this.visit()
      .journey.filter((step) => step.status === 'DONE')
      .map((step) => this.row(step.station.name, step.started_at, step.ended_at));
  });

  protected rate(n: number): void {
    this.rating.set(n);
    this.toast.show(this.t('tracker.done.thanks'));
  }

  private row(station: string, start?: string | null, end?: string | null): SummaryRow {
    const startMs = start ? new Date(start).getTime() : NaN;
    const endMs = end ? new Date(end).getTime() : NaN;
    const minutes =
      Number.isFinite(startMs) && Number.isFinite(endMs)
        ? Math.max(0, Math.round((endMs - startMs) / 60000))
        : null;
    return {
      station,
      start: this.i18n.formatTime(start),
      end: this.i18n.formatTime(end),
      minutes,
    };
  }
}
