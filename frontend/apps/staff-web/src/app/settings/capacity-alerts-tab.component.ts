import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18nService } from '@hqs/i18n';
import { CapacityAlert, CapacityThreshold, ManagementApi } from '../management/management.api';
import { problemDetail, SettingsStore } from './settings.store';

/** Editable row: the inputs hold text so an empty field means "off". */
interface Row {
  threshold: CapacityThreshold;
  wait: string;
  queue: string;
}

/**
 * Tab "Amaran kapasiti" (API-A22): per station, the longest-wait and queue-length thresholds that raise a capacity
 * alert (off by default), the current load and status, then the active alerts and the last 7 days. ADMIN edits;
 * MANAGEMENT reads. Loads its own data when the tab opens.
 */
@Component({
  selector: 'app-capacity-alerts-tab',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="hqs-note hqs-note--info">{{ t('staff.settings.capacity.hint') }}</p>
    <section class="hqs-card set-section">
      <h2>{{ t('staff.settings.tab.capacity') }}</h2>
      <div class="his-grid-wrap">
        <table class="his-grid his-grid--form" data-testid="capacity-thresholds">
          <thead>
            <tr>
              <th>{{ t('staff.settings.capacity.col.station') }}</th>
              <th>{{ t('staff.settings.capacity.wait') }}</th>
              <th>{{ t('staff.settings.capacity.queue') }}</th>
              <th>{{ t('staff.settings.capacity.now') }}</th>
              <th>{{ t('staff.settings.capacity.state') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track row.threshold.station.id) {
              <tr [attr.data-station]="row.threshold.station.id">
                <td>
                  {{ store.name(row.threshold.station.name_bm, row.threshold.station.name_en) }}
                  <span class="hqs-chip hqs-chip--neutral">{{ row.threshold.station.id }}</span>
                </td>
                <td>
                  <input class="his-input w-sm" name="wait" inputmode="numeric" data-field="wait" [placeholder]="t('staff.settings.capacity.off')"
                    [(ngModel)]="row.wait" [disabled]="store.readOnly()" />
                </td>
                <td>
                  <input class="his-input w-sm" name="queue" inputmode="numeric" data-field="queue" [placeholder]="t('staff.settings.capacity.off')"
                    [(ngModel)]="row.queue" [disabled]="store.readOnly()" />
                </td>
                <td class="muted">{{ t('staff.settings.capacity.now_value', { n: row.threshold.waiting, min: row.threshold.longest_wait_min }) }}</td>
                <td>
                  @if (row.threshold.active_kinds.length) {
                    <span class="hqs-chip hqs-chip--amber" data-testid="capacity-state-on">{{ t('staff.settings.capacity.state.on') }}</span>
                  } @else if (row.threshold.wait_alert_minutes || row.threshold.queue_length_alert) {
                    <span class="hqs-chip hqs-chip--success">{{ t('staff.settings.capacity.state.ok') }}</span>
                  } @else {
                    <span class="hqs-chip hqs-chip--neutral">{{ t('staff.settings.capacity.state.off') }}</span>
                  }
                </td>
                <td>
                  <div class="set-row-actions">
                    <button type="button" class="hqs-btn hqs-btn--secondary" data-action="save" [disabled]="store.readOnly() || store.busy()" (click)="save(row)">
                      {{ t('staff.settings.save') }}
                    </button>
                  </div>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="hqs-muted">{{ t('staff.settings.loading') }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @for (block of blocks; track block) {
      <section class="hqs-card set-section" [attr.data-testid]="'capacity-' + block">
        <h2>{{ t('staff.settings.capacity.' + block) }}</h2>
        @let list = block === 'active' ? active() : history();
        @if (list.length) {
          <div class="his-grid-wrap">
            <table class="his-grid">
              <thead>
                <tr>
                  <th>{{ t('staff.settings.capacity.col.station') }}</th>
                  <th>{{ t('staff.settings.capacity.col.kind') }}</th>
                  <th>{{ t('staff.settings.capacity.col.value') }}</th>
                  <th>{{ t('staff.settings.capacity.col.peak') }}</th>
                  <th>{{ t('staff.settings.capacity.col.raised') }}</th>
                  <th>{{ t('staff.settings.capacity.col.cleared') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (a of list; track a.id) {
                  <tr [attr.data-alert]="a.id">
                    <td>{{ store.name(a.station.name_bm, a.station.name_en) }}</td>
                    <td>{{ t('staff.settings.capacity.kind.' + a.kind) }}</td>
                    <td>{{ t('staff.settings.capacity.unit.' + a.kind, { v: a.value, t: a.threshold }) }}</td>
                    <td>{{ a.peak_value }}</td>
                    <td>{{ when(a.raised_at) }}</td>
                    <td>{{ a.cleared_at ? when(a.cleared_at) : '–' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="hqs-muted">{{ t('staff.settings.capacity.none') }}</p>
        }
      </section>
    }
  `,
})
export class CapacityAlertsTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(ManagementApi);
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  protected readonly blocks = ['active', 'history'] as const;
  readonly rows = signal<Row[]>([]);
  readonly active = signal<CapacityAlert[]>([]);
  readonly history = signal<CapacityAlert[]>([]);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      const [thresholds, alerts] = await Promise.all([this.api.capacityThresholds(), this.api.capacityAlerts()]);
      this.rows.set(
        thresholds.map((threshold) => ({
          threshold,
          wait: threshold.wait_alert_minutes ? String(threshold.wait_alert_minutes) : '',
          queue: threshold.queue_length_alert ? String(threshold.queue_length_alert) : '',
        })),
      );
      this.active.set(alerts.active);
      this.history.set(alerts.history);
    } catch (err) {
      this.store.fail(problemDetail(err));
    }
  }

  protected async save(row: Row): Promise<void> {
    const wait = parseThreshold(row.wait);
    const queue = parseThreshold(row.queue);
    if (wait === undefined || queue === undefined) {
      this.store.fail(this.t('staff.settings.capacity.invalid'));
      return;
    }
    const ok = await this.store.save(() =>
      this.api.putCapacityThresholds(row.threshold.station.id, { wait_alert_minutes: wait, queue_length_alert: queue }),
    );
    if (ok) await this.load();
  }

  protected when(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kuala_Lumpur',
    }).format(d);
  }
}

/** "" → null (off); a whole number ≥ 1 → that number; anything else → undefined (invalid). */
export function parseThreshold(text: string | null | undefined): number | null | undefined {
  const v = (text ?? '').trim();
  if (!v) return null;
  if (!/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return n >= 1 ? n : undefined;
}
