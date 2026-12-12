import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, ServicePointConfig, StationConfig } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { seriesTone } from '../queue/labels';
import { SettingsStore } from './settings.store';

/** Tab 3: counters and rooms per station, with the series each one calls (API-A02). */
@Component({
  selector: 'app-counters-tab',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="hqs-note hqs-note--info">{{ t('staff.settings.counters.hint') }}</p>
    @for (st of stations(); track st.id) {
      <section class="hqs-card set-section" [attr.data-station]="st.id">
        <h2>
          {{ store.name(st.name_bm, st.name_en) }}
          <span class="hqs-chip hqs-chip--neutral">{{ st.id }}</span>
          @if (st.location_code) {
            <span class="muted">{{ store.locationName(st.location_code) }}</span>
          }
        </h2>
        <div class="his-grid-wrap">
          <table class="his-grid his-grid--form">
            <thead>
              <tr>
                <th>{{ t('staff.settings.col.code') }}</th>
                <th>{{ t('staff.settings.counters.label') }}</th>
                <th>{{ t('staff.settings.counters.status') }}</th>
                <th>{{ t('staff.settings.counters.series') }}</th>
                <th>{{ t('staff.settings.counters.implicit') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (sp of st.service_points; track sp.id) {
                <tr [attr.data-sp]="sp.id">
                  <td class="code">{{ sp.id }}</td>
                  <td><input class="his-input w-md" name="label" [(ngModel)]="sp.label" [disabled]="store.readOnly()" /></td>
                  <td>
                    <select class="his-select w-sm" name="status" [(ngModel)]="sp.status" [disabled]="store.readOnly()">
                      <option value="OPEN">{{ t('staff.settings.status.OPEN') }}</option>
                      <option value="CLOSED">{{ t('staff.settings.status.CLOSED') }}</option>
                    </select>
                  </td>
                  <td>
                    <div class="set-checks">
                      @for (code of seriesCodes(st); track code) {
                        <label>
                          <input type="checkbox" [checked]="sp.series.includes(code)" [disabled]="store.readOnly()" (change)="toggle(sp, code)" />
                          <span [class]="'hqs-series hqs-series--' + seriesTone(code)">{{ code }}</span>
                        </label>
                      }
                      @if (!sp.series.length) {
                        <span class="muted">{{ t('staff.settings.counters.any') }}</span>
                      }
                    </div>
                  </td>
                  <td><input type="checkbox" name="implicit" [(ngModel)]="sp.implicit_serve_start" [disabled]="store.readOnly()" /></td>
                  <td>
                    <div class="set-row-actions">
                      <button type="button" class="hqs-btn hqs-btn--secondary" data-action="save" [disabled]="store.readOnly() || store.busy()" (click)="save(st, sp)">
                        {{ t('staff.settings.save') }}
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @empty {
      <p class="hqs-muted">{{ t('staff.grid.empty') }}</p>
    }
  `,
})
export class CountersTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(AdminApi);
  protected readonly t = inject(I18nService).t;

  protected seriesTone(code: string | null | undefined): string {
    return seriesTone(code);
  }

  /** Editable copies of stations that have service points; reset whenever the snapshot reloads. */
  protected readonly stations = linkedSignal<StationConfig[]>(() =>
    (this.store.snapshot()?.stations ?? [])
      .filter((st) => st.service_points.length > 0)
      .map((st) => ({
        ...st,
        service_points: [...st.service_points]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((sp) => ({ ...sp, series: [...(sp.series ?? [])] })),
      })),
  );

  /** Series of the station's issuing location; all series when the station has none. */
  protected seriesCodes(st: StationConfig): string[] {
    const all = this.store.series();
    const own = all.filter((s) => s.location_code === st.location_code);
    const codes = (own.length ? own : all).map((s) => s.code);
    for (const code of st.service_points.flatMap((sp) => sp.series)) if (!codes.includes(code)) codes.push(code);
    return codes;
  }

  protected toggle(sp: ServicePointConfig, code: string): void {
    sp.series = sp.series.includes(code) ? sp.series.filter((c) => c !== code) : [...sp.series, code];
  }

  protected save(st: StationConfig, sp: ServicePointConfig): void {
    void this.store.save(() =>
      this.api.putServicePoint(st.id, sp.id, {
        label: sp.label,
        status: sp.status,
        series: sp.series,
        implicit_serve_start: sp.implicit_serve_start,
      }),
    );
  }
}
