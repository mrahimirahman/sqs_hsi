import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, TicketSeriesConfig } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { seriesTone } from '../queue/labels';
import { SettingsStore } from './settings.store';

type SeriesDraft = TicketSeriesConfig & { isNew?: boolean };

const SERIES_CODE = /^[A-Z0-9]{1,4}$/;

/** Tab 1: ticket series (pangkal) per issuing location, API-A17. */
@Component({
  selector: 'app-series-tab',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (g of groups(); track g.code) {
      <section class="hqs-card set-section" [attr.data-location]="g.code">
        <h2>
          {{ store.locationName(g.code) }}
          <span class="hqs-chip hqs-chip--neutral">{{ g.code }}</span>
          <button type="button" class="hqs-btn hqs-btn--ghost" data-action="add-series" [disabled]="store.readOnly()" (click)="add(g.code)">
            <span class="hqs-icon" aria-hidden="true">add</span>
            <span>{{ t('staff.settings.series.add') }}</span>
          </button>
        </h2>
        <div class="his-grid-wrap">
          <table class="his-grid his-grid--form">
            <thead>
              <tr>
                <th>{{ t('staff.settings.col.code') }}</th>
                <th>{{ t('staff.settings.col.name_bm') }}</th>
                <th>{{ t('staff.settings.col.name_en') }}</th>
                <th>{{ t('staff.settings.series.counters_bm') }}</th>
                <th>{{ t('staff.settings.series.counters_en') }}</th>
                <th>{{ t('staff.settings.series.digits') }}</th>
                <th>{{ t('staff.settings.series.ordering') }}</th>
                <th>{{ t('staff.settings.col.active') }}</th>
                <th>{{ t('staff.settings.col.sort') }}</th>
                <th>{{ t('staff.settings.series.service_points') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (r of g.rows; track r) {
                <tr [attr.data-series]="r.isNew ? 'new' : r.code">
                  <td>
                    @if (r.isNew) {
                      <input class="his-input w-xs" name="code" maxlength="4" [(ngModel)]="r.code" [disabled]="store.readOnly()"
                        [placeholder]="t('staff.settings.series.code_hint')" />
                    } @else {
                      <span [class]="'code hqs-series hqs-series--solid hqs-series--' + seriesTone(r.code)">{{ r.code }}</span>
                    }
                  </td>
                  <td><input class="his-input w-md" name="name_bm" [(ngModel)]="r.name_bm" [disabled]="store.readOnly()" /></td>
                  <td><input class="his-input w-md" name="name_en" [(ngModel)]="r.name_en" [disabled]="store.readOnly()" /></td>
                  <td><input class="his-input w-md" name="counters_bm" [(ngModel)]="r.counters_bm" [disabled]="store.readOnly()" /></td>
                  <td><input class="his-input w-md" name="counters_en" [(ngModel)]="r.counters_en" [disabled]="store.readOnly()" /></td>
                  <td><input class="his-input w-xs" type="number" name="digits" min="1" max="8" [(ngModel)]="r.digits" [disabled]="store.readOnly()" /></td>
                  <td>
                    <select class="his-select w-sm" name="ordering" [(ngModel)]="r.ordering" [disabled]="store.readOnly()">
                      <option value="WEIGHTED">{{ t('staff.settings.ordering.WEIGHTED') }}</option>
                      <option value="FIFO">{{ t('staff.settings.ordering.FIFO') }}</option>
                    </select>
                  </td>
                  <td><input type="checkbox" name="active" [(ngModel)]="r.active" [disabled]="store.readOnly()" /></td>
                  <td><input class="his-input w-xs" type="number" name="sort_order" [(ngModel)]="r.sort_order" [disabled]="store.readOnly()" /></td>
                  <td class="muted">{{ (r.service_points ?? []).join(', ') || t('staff.settings.none') }}</td>
                  <td>
                    <div class="set-row-actions">
                      <button type="button" class="hqs-btn hqs-btn--secondary" data-action="save" [disabled]="store.readOnly() || store.busy()" (click)="save(r)">
                        {{ t('staff.settings.save') }}
                      </button>
                      @if (r.isNew) {
                        <button type="button" class="hqs-btn hqs-btn--ghost" (click)="discard(r)">{{ t('staff.settings.cancel') }}</button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="11" class="empty">{{ t('staff.grid.empty') }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export class SeriesTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(AdminApi);
  protected readonly t = inject(I18nService).t;

  protected seriesTone(code: string | null | undefined): string {
    return seriesTone(code);
  }

  /** Editable copies; reset whenever the snapshot reloads. */
  private readonly rows = linkedSignal<SeriesDraft[]>(() =>
    [...this.store.series()]
      .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))
      .map((s) => ({ ...s, service_points: [...(s.service_points ?? [])] })),
  );

  protected readonly groups = computed(() => {
    const rows = this.rows();
    return this.store
      .locationCodes(rows.map((r) => r.location_code))
      .map((code) => ({ code, rows: rows.filter((r) => r.location_code === code) }));
  });

  protected add(location: string): void {
    const inLocation = this.rows().filter((r) => r.location_code === location);
    const sort = Math.max(0, ...inLocation.map((r) => r.sort_order)) + 1;
    this.rows.update((rows) => [
      ...rows,
      {
        isNew: true,
        code: '',
        location_code: location,
        name_bm: '',
        name_en: '',
        counters_bm: '',
        counters_en: '',
        digits: 4,
        ordering: 'WEIGHTED',
        active: true,
        sort_order: sort,
        service_points: [],
      },
    ]);
  }

  protected discard(row: SeriesDraft): void {
    this.rows.update((rows) => rows.filter((r) => r !== row));
  }

  protected save(row: SeriesDraft): void {
    const code = (row.code ?? '').trim().toUpperCase();
    if (!SERIES_CODE.test(code)) {
      this.store.fail(this.t('staff.settings.series.code_invalid'));
      return;
    }
    row.code = code;
    void this.store.save(() =>
      this.api.putSeries(code, {
        location_code: row.location_code,
        name_bm: row.name_bm,
        name_en: row.name_en,
        counters_bm: row.counters_bm || null,
        counters_en: row.counters_en || null,
        digits: Number(row.digits),
        ordering: row.ordering,
        active: row.active,
        sort_order: Number(row.sort_order),
      }),
    );
  }
}
