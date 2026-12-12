import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ManagementApi, SatisfactionReport, SatisfactionStat } from '../management/management.api';
import { HisShellComponent } from '../shell/his-shell.component';

const TIME_ZONE = 'Asia/Kuala_Lumpur';

/** Material Symbols face for a score 1..5 (rounded average). */
export function faceIcon(score: number | null | undefined): string {
  if (score == null) return 'sentiment_neutral';
  const n = Math.min(5, Math.max(1, Math.round(score)));
  return ['sentiment_very_dissatisfied', 'sentiment_dissatisfied', 'sentiment_neutral', 'sentiment_satisfied', 'sentiment_very_satisfied'][n - 1];
}

/** `YYYY-MM-DD` of a date in Malaysian time. */
export function klDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TIME_ZONE }).format(date);
}

/** One bar of the daily trend, in SVG user units. */
interface TrendBar {
  date: string;
  label: string;
  x: number;
  y: number;
  height: number;
  ratings: number;
  average: number | null;
  title: string;
}

const CHART = { width: 640, height: 180, top: 12, bottom: 28, left: 28, right: 8 };

/**
 * `/reports/satisfaction` (SCR-17 "Patient satisfaction", API-A13): face ratings 1–5 per clinic for a date range
 * (default the last 7 days), with the average as a face, the distribution 1..5 as a stacked bar, the response rate,
 * a daily trend as inline SVG bars and "Muat turun CSV". ADMIN or MANAGEMENT; QMS admin page, so SQS chrome.
 */
@Component({
  selector: 'app-satisfaction-page',
  imports: [FormsModule, HisShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-his-shell [department]="t('staff.reports.satisfaction.title')">
      <div class="his-titlerow">
        <h1 class="his-title">
          {{ t('staff.reports.satisfaction.title') }}
          <span class="his-title__sub">{{ t('staff.reports.satisfaction.subtitle') }}</span>
        </h1>
        <div class="his-actions">
          <button type="button" class="hqs-btn hqs-btn--secondary" data-testid="csv" [disabled]="busy() || !report()" (click)="downloadCsv()">
            <span class="hqs-icon" aria-hidden="true">download</span>
            <span>{{ t('staff.reports.csv') }}</span>
          </button>
        </div>
      </div>

      <form class="hqs-card sat-filter" (ngSubmit)="load()">
        <label>
          <span>{{ t('staff.reports.from') }}</span>
          <input class="his-input" type="date" name="from" data-testid="from" [ngModel]="from()" (ngModelChange)="from.set($event)" required />
        </label>
        <label>
          <span>{{ t('staff.reports.to') }}</span>
          <input class="his-input" type="date" name="to" data-testid="to" [ngModel]="to()" (ngModelChange)="to.set($event)" required />
        </label>
        <button type="submit" class="hqs-btn hqs-btn--primary" data-testid="apply" [disabled]="busy()">
          <span class="hqs-icon" aria-hidden="true">search</span>
          <span>{{ t('staff.reports.apply') }}</span>
        </button>
      </form>

      @if (error(); as err) {
        <p class="hqs-note hqs-note--danger" role="alert" data-testid="report-error">{{ err }}</p>
      }

      @if (report(); as r) {
        <div class="sat-tiles" data-testid="tiles">
          <div class="hqs-card sat-tile">
            <span class="sat-tile__label">{{ t('staff.reports.tile.ratings') }}</span>
            <span class="sat-tile__value" data-testid="tile-ratings">{{ r.totals.ratings }}</span>
          </div>
          <div class="hqs-card sat-tile">
            <span class="sat-tile__label">{{ t('staff.reports.tile.average') }}</span>
            <span class="sat-tile__value" data-testid="tile-average">
              <span class="hqs-icon sat-face" [attr.data-score]="round(r.totals.average)" aria-hidden="true">{{ face(r.totals.average) }}</span>
              {{ avg(r.totals.average) }}
            </span>
          </div>
          <div class="hqs-card sat-tile">
            <span class="sat-tile__label">{{ t('staff.reports.tile.rate') }}</span>
            <span class="sat-tile__value" data-testid="tile-rate">{{ percent(r.totals.response_rate) }}</span>
          </div>
          <div class="hqs-card sat-tile">
            <span class="sat-tile__label">{{ t('staff.reports.tile.completed') }}</span>
            <span class="sat-tile__value">{{ r.totals.completed_visits }}</span>
          </div>
        </div>

        <section class="hqs-card set-section" aria-labelledby="sat-clinic-title">
          <h2 id="sat-clinic-title">{{ t('staff.reports.per_clinic') }}</h2>
          <div class="his-grid-wrap">
            <table class="his-grid" data-testid="clinic-table">
              <thead>
                <tr>
                  <th>{{ t('staff.reports.col.station') }}</th>
                  <th class="num">{{ t('staff.reports.col.ratings') }}</th>
                  <th>{{ t('staff.reports.col.average') }}</th>
                  <th>{{ t('staff.reports.col.distribution') }}</th>
                  <th class="num">{{ t('staff.reports.col.completed') }}</th>
                  <th class="num">{{ t('staff.reports.col.rate') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (s of r.stations; track s.station?.id) {
                  <tr [attr.data-station]="s.station?.id">
                    <td>{{ stationName(s) }}</td>
                    <td class="num">{{ s.ratings }}</td>
                    <td class="sat-avg">
                      <span class="hqs-icon sat-face" [attr.data-score]="round(s.average)" aria-hidden="true">{{ face(s.average) }}</span>
                      <span>{{ avg(s.average) }}</span>
                    </td>
                    <td>
                      <div class="sat-dist" role="img" [attr.aria-label]="distributionLabel(s)">
                        @for (n of s.distribution; track $index) {
                          @if (n > 0) {
                            <span class="sat-dist__seg" [attr.data-score]="$index + 1" [style.flex-grow]="n"
                              [title]="t('staff.reports.score', { n: $index + 1, count: n })">{{ n }}</span>
                          }
                        }
                      </div>
                    </td>
                    <td class="num">{{ s.completed_visits }}</td>
                    <td class="num">{{ percent(s.response_rate) }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="hqs-muted">{{ t('staff.reports.empty') }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <section class="hqs-card set-section" aria-labelledby="sat-trend-title">
          <h2 id="sat-trend-title">{{ t('staff.reports.trend') }}</h2>
          <svg class="sat-trend" data-testid="trend" [attr.viewBox]="'0 0 ' + chart.width + ' ' + chart.height" role="img"
            [attr.aria-label]="t('staff.reports.trend')" preserveAspectRatio="none">
            @for (g of gridlines; track g) {
              <line class="sat-trend__grid" [attr.x1]="chart.left" [attr.x2]="chart.width - chart.right" [attr.y1]="gridY(g)" [attr.y2]="gridY(g)" />
              <text class="sat-trend__axis" [attr.x]="chart.left - 6" [attr.y]="gridY(g) + 4" text-anchor="end">{{ g }}</text>
            }
            @for (b of bars(); track b.date) {
              <g class="sat-trend__bar" [attr.data-date]="b.date">
                <title>{{ b.title }}</title>
                @if (b.average !== null) {
                  <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="barWidth()" [attr.height]="b.height" [attr.data-score]="round(b.average)" rx="2" />
                }
                <text class="sat-trend__axis" [attr.x]="b.x + barWidth() / 2" [attr.y]="chart.height - 10" text-anchor="middle">{{ b.label }}</text>
              </g>
            }
          </svg>
        </section>
      } @else if (busy()) {
        <p class="hqs-muted">{{ t('staff.reports.loading') }}</p>
      }
    </app-his-shell>
  `,
  styles: `
    .sat-filter {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: var(--hqs-space-md);
      margin-bottom: var(--hqs-space-md);
    }
    .sat-filter label {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-micro);
      font-size: 14px;
      color: var(--hqs-muted);
    }
    .sat-tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: var(--hqs-space-sm);
      margin-bottom: var(--hqs-space-md);
    }
    .sat-tile {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-micro);
    }
    .sat-tile__label {
      font-size: 13px;
      color: var(--hqs-muted);
    }
    .sat-tile__value {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-xs);
      font-family: var(--hqs-font-number);
      font-size: 28px;
      font-weight: 600;
      color: var(--hqs-text);
    }
    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .sat-avg {
      white-space: nowrap;
    }
    .sat-avg > * {
      vertical-align: middle;
    }
    .sat-face {
      font-size: 24px;
    }
    .sat-tile__value .sat-face {
      font-size: 32px;
    }
    [data-score='1'] {
      --sat-c: var(--hqs-danger);
    }
    [data-score='2'] {
      --sat-c: var(--hqs-series-c);
    }
    [data-score='3'] {
      --sat-c: var(--hqs-attention);
    }
    [data-score='4'] {
      --sat-c: var(--hqs-teal-on-dark);
    }
    [data-score='5'] {
      --sat-c: var(--hqs-success);
    }
    .sat-face[data-score] {
      color: var(--sat-c);
    }
    .sat-dist {
      display: flex;
      min-width: 160px;
      height: 20px;
      border-radius: var(--hqs-radius-sm);
      overflow: hidden;
      background: var(--hqs-bg);
    }
    .sat-dist__seg {
      flex-basis: 0;
      min-width: 16px;
      background: var(--sat-c);
      color: var(--hqs-on-dark);
      font-size: 11px;
      line-height: 20px;
      text-align: center;
    }
    .sat-trend {
      width: 100%;
      height: 200px;
      display: block;
    }
    .sat-trend rect {
      fill: var(--sat-c, var(--hqs-teal));
    }
    .sat-trend__grid {
      stroke: var(--hqs-line);
      stroke-width: 1;
    }
    .sat-trend__axis {
      fill: var(--hqs-muted);
      font-size: 11px;
    }
  `,
})
export class SatisfactionPage {
  private readonly api = inject(ManagementApi);
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  protected readonly chart = CHART;
  protected readonly gridlines = [1, 2, 3, 4, 5];

  readonly from = signal(klDate(new Date(Date.now() - 6 * 86_400_000)));
  readonly to = signal(klDate(new Date()));
  readonly report = signal<SatisfactionReport | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  protected readonly barWidth = computed(() => {
    const n = Math.max(1, this.report()?.days.length ?? 1);
    const slot = (CHART.width - CHART.left - CHART.right) / n;
    return Math.max(2, slot * 0.7);
  });

  protected readonly bars = computed<TrendBar[]>(() => {
    const days = this.report()?.days ?? [];
    const n = Math.max(1, days.length);
    const slot = (CHART.width - CHART.left - CHART.right) / n;
    const width = this.barWidth();
    const plot = CHART.height - CHART.top - CHART.bottom;
    // label every day up to two weeks, then about 10 labels
    const every = Math.max(1, Math.ceil(n / 10));
    return days.map((d, i) => {
      const avg = d.average ?? null;
      const height = avg == null ? 0 : (avg / 5) * plot;
      const date = d.date ?? '';
      return {
        date,
        label: i % every === 0 ? date.slice(8, 10) + '/' + date.slice(5, 7) : '',
        x: CHART.left + i * slot + (slot - width) / 2,
        y: CHART.top + plot - height,
        height,
        ratings: d.ratings,
        average: avg,
        title: this.t('staff.reports.day', {
          date,
          avg: avg == null ? this.t('staff.reports.no_avg') : avg.toFixed(2),
          n: d.ratings,
        }),
      };
    });
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.validRange()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.report.set(await this.api.satisfaction({ from: this.from(), to: this.to() }));
    } catch (err) {
      this.error.set(problemDetail(err));
    } finally {
      this.busy.set(false);
    }
  }

  async downloadCsv(): Promise<void> {
    if (!this.validRange()) return;
    this.busy.set(true);
    try {
      const csv = await this.api.satisfactionCsv({ from: this.from(), to: this.to() });
      saveText(csv, `laporan-kepuasan-${this.from()}-${this.to()}.csv`);
    } catch (err) {
      this.error.set(problemDetail(err));
    } finally {
      this.busy.set(false);
    }
  }

  private validRange(): boolean {
    if (!this.from() || !this.to() || this.from() > this.to()) {
      this.error.set(this.t('staff.reports.range_invalid'));
      return false;
    }
    return true;
  }

  protected face(score: number | null | undefined): string {
    return faceIcon(score);
  }

  protected round(score: number | null | undefined): number | null {
    return score == null ? null : Math.min(5, Math.max(1, Math.round(score)));
  }

  protected avg(score: number | null | undefined): string {
    return score == null ? '–' : score.toFixed(2);
  }

  protected percent(rate: number | null | undefined): string {
    return rate == null ? '–' : `${Math.round(rate * 100)}%`;
  }

  protected stationName(s: SatisfactionStat): string {
    const st = s.station;
    if (!st) return '';
    return (this.i18n.lang() === 'en' ? st.name_en || st.name_bm : st.name_bm || st.name_en) || st.id;
  }

  protected distributionLabel(s: SatisfactionStat): string {
    return s.distribution.map((count, i) => this.t('staff.reports.score', { n: i + 1, count })).join(', ');
  }

  protected gridY(score: number): number {
    const plot = CHART.height - CHART.top - CHART.bottom;
    return CHART.top + plot - (score / 5) * plot;
  }
}

function problemDetail(err: unknown): string {
  const e = ApiError.from(err);
  return e.problem.detail || e.problem.title || e.code;
}

/** Hand the CSV to the browser as a download (UTF-8 with the server's BOM). */
function saveText(text: string, filename: string): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
