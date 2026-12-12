import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, StationConfig } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { SettingsStore } from './settings.store';

/** Editable copy of one station's queue rules; numbers are null when unset (MAX_CALLS / rule off). */
interface RuleRow {
  station: StationConfig;
  autoNoShow: boolean;
  afterCalls: number | null;
  requeueOnce: boolean;
  lateMin: number | null;
}

/**
 * Tab "Peraturan giliran" (API-A20, docs/spec/02 §6): per station, the automatic no-show rule
 * (re-queue once, then release as NO_SHOW after CALL_TIMEOUT_MIN) and the late-arrival rule
 * (standard weight for patients who check in too long after the appointment). Both off by default.
 */
@Component({
  selector: 'app-queue-rules-tab',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="hqs-note hqs-note--info">{{ t('staff.settings.queue_rules.hint', { calls: maxCalls(), timeout: timeoutMin() }) }}</p>
    <section class="hqs-card set-section">
      <div class="his-grid-wrap">
        <table class="his-grid his-grid--form" data-testid="queue-rules">
          <thead>
            <tr>
              <th>{{ t('staff.settings.queue_rules.station') }}</th>
              <th>{{ t('staff.settings.queue_rules.auto_no_show') }}</th>
              <th>{{ t('staff.settings.queue_rules.after_calls') }}</th>
              <th>{{ t('staff.settings.queue_rules.requeue_once') }}</th>
              <th>{{ t('staff.settings.queue_rules.late_min') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track row.station.id) {
              <tr [attr.data-station]="row.station.id">
                <td>
                  {{ store.name(row.station.name_bm, row.station.name_en) }}
                  <span class="hqs-chip hqs-chip--neutral">{{ row.station.id }}</span>
                </td>
                <td>
                  <label class="set-checks">
                    <input type="checkbox" name="auto_no_show" [(ngModel)]="row.autoNoShow" [disabled]="store.readOnly()" />
                    <span>{{ t(row.autoNoShow ? 'staff.settings.queue_rules.on' : 'staff.settings.queue_rules.off') }}</span>
                  </label>
                </td>
                <td>
                  <input
                    class="his-input w-sm"
                    type="number"
                    min="1"
                    max="10"
                    name="after_calls"
                    [placeholder]="maxCalls()"
                    [(ngModel)]="row.afterCalls"
                    [disabled]="store.readOnly() || !row.autoNoShow"
                  />
                </td>
                <td>
                  <input type="checkbox" name="requeue_once" [(ngModel)]="row.requeueOnce" [disabled]="store.readOnly() || !row.autoNoShow" />
                </td>
                <td>
                  <input
                    class="his-input w-sm"
                    type="number"
                    min="1"
                    max="480"
                    name="late_min"
                    [placeholder]="t('staff.settings.queue_rules.off')"
                    [(ngModel)]="row.lateMin"
                    [disabled]="store.readOnly()"
                  />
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
                <td colspan="6" class="empty">{{ t('staff.grid.empty') }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class QueueRulesTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(AdminApi);
  protected readonly t = inject(I18nService).t;

  /** Editable rows, reset whenever the snapshot reloads. */
  protected readonly rows = linkedSignal<RuleRow[]>(() =>
    (this.store.snapshot()?.stations ?? []).map((station) => ({
      station,
      autoNoShow: !!station.auto_no_show_enabled,
      afterCalls: station.auto_no_show_after_calls ?? null,
      requeueOnce: station.auto_requeue_once ?? true,
      lateMin: station.late_arrival_min ?? null,
    })),
  );

  protected maxCalls(): number {
    return this.store.snapshot()?.stations.find((s) => s.max_calls)?.max_calls ?? 3;
  }

  protected timeoutMin(): number {
    return this.store.snapshot()?.stations.find((s) => s.call_timeout_min)?.call_timeout_min ?? 3;
  }

  protected save(row: RuleRow): void {
    const afterCalls = toWhole(row.afterCalls);
    const lateMin = toWhole(row.lateMin);
    if (afterCalls !== 0 && (afterCalls < 1 || afterCalls > 10)) {
      this.store.fail(this.t('staff.settings.queue_rules.invalid_calls'));
      return;
    }
    if (lateMin !== 0 && (lateMin < 1 || lateMin > 480)) {
      this.store.fail(this.t('staff.settings.queue_rules.invalid_late'));
      return;
    }
    void this.store.save(() =>
      this.api.putStation(row.station.id, {
        auto_no_show_enabled: row.autoNoShow,
        auto_no_show_after_calls: afterCalls,
        auto_requeue_once: row.requeueOnce,
        late_arrival_min: lateMin,
      }),
    );
  }
}

/** Empty input → 0 (the API's "unset"); otherwise the whole number typed. */
function toWhole(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : -1;
}
