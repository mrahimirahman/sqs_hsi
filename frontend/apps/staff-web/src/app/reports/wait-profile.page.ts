import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, ApiError, StationConfig } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';
import { ManagementApi, WaitProfile, WaitProfileRow } from '../management/management.api';
import { HisShellComponent } from '../shell/his-shell.component';

const TIME_ZONE = 'Asia/Kuala_Lumpur';

/** ISO day of week (1 = Monday .. 7 = Sunday) of a date in Malaysian time. */
export function klIsoDow(date: Date): number {
  const short = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: TIME_ZONE }).format(date);
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(short) + 1;
}

/** One hour of the chart, in SVG user units; `median`/`p80` in minutes, null when the hour has no waits. */
export interface HourBar {
  hour: number;
  label: string;
  x: number;
  y: number;
  height: number;
  p80Y: number | null;
  median: number | null;
  p80: number | null;
  samples: number;
  title: string;
}

const CHART = { width: 640, height: 200, top: 12, bottom: 28, left: 34, right: 8 };
/** Hours always shown (clinic day), widened when the profile has data outside them. */
const DAY_FROM = 7;
const DAY_TO = 18;

/** Gridline step and top of the y axis for a maximum in minutes. */
export function waitScale(max: number): { top: number; step: number } {
  const steps = [5, 10, 15, 20, 30, 60];
  const step = steps.find((s) => max / s <= 5) ?? 120;
  return { top: Math.max(step, Math.ceil(max / step) * step), step };
}

/**
 * `/reports/wait-profile` (spec/02 §7.1, API-A25/A26): median wait by hour for a station and weekday from the
 * historical profile, P80 as a tick above each bar, with a table view. ADMIN may rebuild the profile now.
 * ADMIN or MANAGEMENT; QMS admin page, so SQS chrome.
 */
@Component({
  selector: 'app-wait-profile-page',
  imports: [FormsModule, HisShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-his-shell [department]="t('staff.reports.wait.title')">
      <div class="his-titlerow">
        <h1 class="his-title">
          {{ t('staff.reports.wait.title') }}
          <span class="his-title__sub">{{ t('staff.reports.wait.subtitle') }}</span>
        </h1>
        <div class="his-actions">
          @if (context.isAdmin()) {
            <button type="button" class="hqs-btn hqs-btn--secondary" data-testid="rebuild" [disabled]="busy()" (click)="rebuild()">
              <span class="hqs-icon" aria-hidden="true">refresh</span>
              <span>{{ t('staff.reports.wait.rebuild') }}</span>
            </button>
          }
        </div>
      </div>

      <form class="hqs-card wp-filter" (ngSubmit)="load()">
        <label>
          <span>{{ t('staff.reports.col.station') }}</span>
          <select class="his-input" name="station" data-testid="station" [ngModel]="station()" (ngModelChange)="station.set($event)" required>
            @for (s of stations(); track s.id) {
              <option [value]="s.id">{{ stationLabel(s) }}</option>
            }
          </select>
        </label>
        <label>
          <span>{{ t('staff.reports.wait.day') }}</span>
          <select class="his-input" name="dow" data-testid="dow" [ngModel]="dow()" (ngModelChange)="dow.set(+$event)">
            @for (d of days; track d) {
              <option [value]="d">{{ t('staff.reports.wait.dow.' + d) }}</option>
            }
          </select>
        </label>
        <button type="submit" class="hqs-btn hqs-btn--primary" data-testid="apply" [disabled]="busy() || !station()">
          <span class="hqs-icon" aria-hidden="true">search</span>
          <span>{{ t('staff.reports.apply') }}</span>
        </button>
      </form>

      @if (error(); as err) {
        <p class="hqs-note hqs-note--danger" role="alert" data-testid="report-error">{{ err }}</p>
      }
      @if (notice(); as n) {
        <p class="hqs-note" role="status" data-testid="rebuild-done">{{ n }}</p>
      }

      @if (profile(); as p) {
        <section class="hqs-card set-section" aria-labelledby="wp-chart-title">
          <h2 id="wp-chart-title">{{ t('staff.reports.wait.chart') }}</h2>
          <p class="hqs-muted wp-meta" data-testid="window">
            @if (p.window_from) {
              {{ t('staff.reports.wait.window', { from: p.window_from, to: p.window_to ?? '', weeks: p.history_weeks }) }}
            } @else {
              {{ t('staff.reports.wait.never_built') }}
            }
          </p>
          @if (hasData()) {
            <svg class="wp-chart" data-testid="chart" [attr.viewBox]="'0 0 ' + chart.width + ' ' + chart.height" role="img"
              [attr.aria-label]="t('staff.reports.wait.chart')" preserveAspectRatio="none">
              @for (g of gridlines(); track g) {
                <line class="wp-chart__grid" [attr.x1]="chart.left" [attr.x2]="chart.width - chart.right" [attr.y1]="gridY(g)" [attr.y2]="gridY(g)" />
                <text class="wp-chart__axis" [attr.x]="chart.left - 6" [attr.y]="gridY(g) + 4" text-anchor="end">{{ g }}</text>
              }
              @for (b of bars(); track b.hour) {
                <g class="wp-chart__bar" [attr.data-hour]="b.hour">
                  <title>{{ b.title }}</title>
                  <rect class="wp-chart__hit" [attr.x]="b.x - 2" [attr.y]="chart.top" [attr.width]="barWidth() + 4"
                    [attr.height]="chart.height - chart.top - chart.bottom" />
                  @if (b.median !== null) {
                    <path class="wp-chart__median" [attr.d]="barPath(b)" />
                  }
                  @if (b.p80Y !== null) {
                    <line class="wp-chart__p80" [attr.x1]="b.x" [attr.x2]="b.x + barWidth()" [attr.y1]="b.p80Y" [attr.y2]="b.p80Y" />
                  }
                  <text class="wp-chart__axis" [attr.x]="b.x + barWidth() / 2" [attr.y]="chart.height - 10" text-anchor="middle">{{ b.label }}</text>
                </g>
              }
            </svg>
            <p class="wp-legend">
              <span class="wp-key wp-key--median" aria-hidden="true"></span>{{ t('staff.reports.wait.legend.median') }}
              <span class="wp-key wp-key--p80" aria-hidden="true"></span>{{ t('staff.reports.wait.legend.p80') }}
            </p>

            <details class="wp-table">
              <summary>{{ t('staff.reports.wait.table') }}</summary>
              <div class="his-grid-wrap">
                <table class="his-grid" data-testid="hour-table">
                  <thead>
                    <tr>
                      <th>{{ t('staff.reports.wait.col.hour') }}</th>
                      <th class="num">{{ t('staff.reports.wait.col.wait_median') }}</th>
                      <th class="num">{{ t('staff.reports.wait.col.wait_p80') }}</th>
                      <th class="num">{{ t('staff.reports.wait.col.service_median') }}</th>
                      <th class="num">{{ t('staff.reports.wait.col.throughput') }}</th>
                      <th class="num">{{ t('staff.reports.wait.col.points') }}</th>
                      <th class="num">{{ t('staff.reports.wait.col.samples') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (r of p.rows; track r.hour) {
                      <tr [attr.data-hour]="r.hour">
                        <td>{{ hourLabel(r.hour) }}</td>
                        <td class="num">{{ num(r.wait_median_min) }}</td>
                        <td class="num">{{ num(r.wait_p80_min) }}</td>
                        <td class="num">{{ num(r.service_median_min) }}</td>
                        <td class="num">{{ num(r.throughput_per_hour) }}</td>
                        <td class="num">{{ num(r.open_points) }}</td>
                        <td class="num">{{ r.samples }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </details>
          } @else {
            <p class="hqs-muted" data-testid="empty">{{ t('staff.reports.wait.empty') }}</p>
          }
        </section>
      } @else if (busy()) {
        <p class="hqs-muted">{{ t('staff.reports.loading') }}</p>
      }
    </app-his-shell>
  `,
  styles: `
    .wp-filter {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: var(--hqs-space-md);
      margin-bottom: var(--hqs-space-md);
    }
    .wp-filter label {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-micro);
      font-size: 14px;
      color: var(--hqs-muted);
    }
    .wp-meta {
      margin: 0 0 var(--hqs-space-sm);
      font-size: 13px;
    }
    .wp-chart {
      width: 100%;
      height: 220px;
      display: block;
    }
    .wp-chart__grid {
      stroke: var(--hqs-line);
      stroke-width: 1;
    }
    .wp-chart__axis {
      fill: var(--hqs-muted);
      font-size: 11px;
    }
    .wp-chart__hit {
      fill: transparent;
    }
    .wp-chart__median {
      fill: var(--hqs-teal);
    }
    .wp-chart__bar:hover .wp-chart__median {
      fill: var(--hqs-teal-on-dark, var(--hqs-teal));
    }
    .wp-chart__p80 {
      stroke: var(--hqs-text);
      stroke-width: 2;
    }
    .wp-legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--hqs-space-xs);
      font-size: 13px;
      color: var(--hqs-muted);
    }
    .wp-key {
      display: inline-block;
      width: 14px;
      margin-left: var(--hqs-space-sm);
    }
    .wp-key--median {
      height: 10px;
      border-radius: 2px;
      background: var(--hqs-teal);
    }
    .wp-key--p80 {
      height: 0;
      border-top: 2px solid var(--hqs-text);
    }
    .wp-table summary {
      cursor: pointer;
      margin: var(--hqs-space-sm) 0;
      color: var(--hqs-text);
    }
    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class WaitProfilePage {
  private readonly api = inject(ManagementApi);
  private readonly admin = inject(AdminApi);
  private readonly i18n = inject(I18nService);
  protected readonly context = inject(StaffContext);
  protected readonly t = this.i18n.t;

  protected readonly chart = CHART;
  protected readonly days = [1, 2, 3, 4, 5, 6, 7];

  readonly stations = signal<StationConfig[]>([]);
  readonly station = signal('');
  readonly dow = signal(klIsoDow(new Date()));
  readonly profile = signal<WaitProfile | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  /** Rows of the selected station and weekday with a wait median. */
  protected readonly hasData = computed(() => (this.profile()?.rows ?? []).some((r) => r.wait_median_min != null));

  private readonly hours = computed(() => {
    const rows = (this.profile()?.rows ?? []).filter((r) => r.wait_median_min != null);
    const from = Math.min(DAY_FROM, ...rows.map((r) => r.hour));
    const to = Math.max(DAY_TO, ...rows.map((r) => r.hour));
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });

  protected readonly scale = computed(() => {
    const rows = this.profile()?.rows ?? [];
    const max = Math.max(1, ...rows.map((r) => r.wait_p80_min ?? r.wait_median_min ?? 0));
    return waitScale(max);
  });

  protected readonly gridlines = computed(() => {
    const { top, step } = this.scale();
    return Array.from({ length: top / step + 1 }, (_, i) => i * step);
  });

  protected readonly barWidth = computed(() => {
    const slot = (CHART.width - CHART.left - CHART.right) / Math.max(1, this.hours().length);
    return Math.max(2, slot - 2 - slot * 0.25);
  });

  protected readonly bars = computed<HourBar[]>(() => {
    const byHour = new Map<number, WaitProfileRow>((this.profile()?.rows ?? []).map((r) => [r.hour, r]));
    const hours = this.hours();
    const slot = (CHART.width - CHART.left - CHART.right) / Math.max(1, hours.length);
    const width = this.barWidth();
    const plot = CHART.height - CHART.top - CHART.bottom;
    const top = this.scale().top;
    return hours.map((hour, i) => {
      const r = byHour.get(hour);
      const median = r?.wait_median_min ?? null;
      const p80 = r?.wait_p80_min ?? null;
      const height = median == null ? 0 : (median / top) * plot;
      return {
        hour,
        label: String(hour).padStart(2, '0'),
        x: CHART.left + i * slot + (slot - width) / 2,
        y: CHART.top + plot - height,
        height,
        p80Y: p80 == null ? null : CHART.top + plot - (p80 / top) * plot,
        median,
        p80,
        samples: r?.wait_samples ?? 0,
        title:
          median == null
            ? this.t('staff.reports.wait.hour_empty', { hour: this.hourLabel(hour) })
            : this.t('staff.reports.wait.hour', {
                hour: this.hourLabel(hour),
                median: this.num(median),
                p80: this.num(p80),
                n: r?.wait_samples ?? 0,
              }),
      };
    });
  });

  constructor() {
    void this.init();
  }

  private async init(): Promise<void> {
    this.busy.set(true);
    try {
      const config = await this.admin.config();
      const list = (config.stations ?? []).filter((s) => s.type !== 'PHARMACY');
      this.stations.set(list);
      const preferred = list.find((s) => this.context.stationIds().includes(s.id)) ?? list[0];
      if (preferred) this.station.set(preferred.id);
    } catch (err) {
      this.error.set(problemDetail(err));
    } finally {
      this.busy.set(false);
    }
    if (this.station()) await this.load();
  }

  async load(): Promise<void> {
    if (!this.station()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.profile.set(await this.api.waitProfile(this.station(), this.dow()));
    } catch (err) {
      this.error.set(problemDetail(err));
    } finally {
      this.busy.set(false);
    }
  }

  async rebuild(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      const r = await this.api.rebuildWaitProfile();
      this.notice.set(this.t('staff.reports.wait.rebuilt', { rows: r.rows, stations: r.stations }));
    } catch (err) {
      this.error.set(problemDetail(err));
    } finally {
      this.busy.set(false);
    }
    await this.load();
  }

  protected stationLabel(s: StationConfig): string {
    return (this.i18n.lang() === 'en' ? s.name_en || s.name_bm : s.name_bm || s.name_en) || s.id;
  }

  protected hourLabel(hour: number): string {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  protected num(v: number | null | undefined): string {
    return v == null ? '–' : (Math.round(v * 10) / 10).toString();
  }

  protected gridY(minutes: number): number {
    const plot = CHART.height - CHART.top - CHART.bottom;
    return CHART.top + plot - (minutes / this.scale().top) * plot;
  }

  /** A bar with a 4px rounded top anchored square to the baseline. */
  protected barPath(b: HourBar): string {
    const w = this.barWidth();
    const r = Math.min(4, w / 2, b.height);
    const base = b.y + b.height;
    return `M${b.x},${base} V${b.y + r} Q${b.x},${b.y} ${b.x + r},${b.y} H${b.x + w - r} Q${b.x + w},${b.y} ${b.x + w},${b.y + r} V${base} Z`;
  }
}

function problemDetail(err: unknown): string {
  const e = ApiError.from(err);
  return e.problem.detail || e.problem.title || e.code;
}
