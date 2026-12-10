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

/** "Visit complete": per-station times, total minutes, a 1–5 rating and the expiry note. */
@Component({
  selector: 'app-done-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card hero">
      <span class="hqs-chip hqs-chip--success">✓ {{ t('journey.status.DONE') }}</span>
      <h2 class="title">{{ t('tracker.done.title') }}</h2>
      <p class="hqs-muted">{{ t('tracker.done.subtitle', { hospital: t('common.hospital') }) }}</p>
      @if (totalMin() !== null) {
        <p class="total">{{ t('tracker.done.total', { n: totalMin() }) }}</p>
      }
    </section>

    @if (rows().length) {
      <section class="hqs-card">
        <table class="times">
          <tbody>
            @for (row of rows(); track $index) {
              <tr>
                <td class="station">{{ row.station }}</td>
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
      </section>
    }

    <section class="hqs-card rating">
      <h3 class="subtitle">{{ t('tracker.done.rate') }}</h3>
      @if (rating() === null) {
        <div class="stars" role="group" [attr.aria-label]="t('tracker.done.rate')">
          @for (n of [1, 2, 3, 4, 5]; track n) {
            <button type="button" class="hqs-btn hqs-btn--secondary star" (click)="rate(n)">
              {{ n }}
            </button>
          }
        </div>
        <p class="hqs-muted hint">{{ t('tracker.done.rate_hint') }}</p>
      } @else {
        <p class="thanks">{{ t('tracker.done.thanks') }}</p>
      }
    </section>

    <p class="hqs-muted expires">{{ t('tracker.done.expires') }}</p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }
    .hero {
      display: grid;
      gap: 6px;
      justify-items: start;
    }
    .title {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .total {
      margin-top: 6px;
      font-size: 18px;
      font-weight: 700;
      color: var(--hqs-teal-dark);
    }
    .times {
      width: 100%;
      border-collapse: collapse;
      font-size: 15px;
    }
    .times td {
      padding: 10px 0;
      border-bottom: 1px solid var(--hqs-line);
      vertical-align: top;
    }
    .times tr:last-child td {
      border-bottom: 0;
    }
    .station {
      font-weight: 600;
    }
    .span {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      padding-left: 10px;
    }
    .mins {
      text-align: right;
      font-weight: 600;
      white-space: nowrap;
      padding-left: 10px;
    }
    .subtitle {
      font-size: 16px;
      font-weight: 700;
      margin-bottom: 10px;
    }
    .stars {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
    }
    .star {
      padding: 0;
      font-size: 18px;
    }
    .hint {
      margin-top: 8px;
      font-size: 13px;
    }
    .thanks {
      color: var(--hqs-teal-dark);
      font-weight: 600;
    }
    .expires {
      text-align: center;
      font-size: 13px;
      padding-bottom: 8px;
    }
  `,
})
export class DoneSummaryComponent {
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly t = this.i18n.t;

  readonly visit = input.required<VisitView>();
  readonly done = input<TrackerDoneEvent | null>(null);

  protected readonly rating = signal<number | null>(null);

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
