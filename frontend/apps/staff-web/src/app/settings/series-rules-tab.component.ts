import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, SeriesRuleKind, TicketSeriesRuleConfig } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { SettingsStore, splitList } from './settings.store';

interface RuleDraft extends Omit<TicketSeriesRuleConfig, 'values'> {
  valuesText: string;
  confirmDelete?: boolean;
}

const KINDS: readonly SeriesRuleKind[] = ['CATEGORY', 'DEPARTMENT', 'REDIRECT', 'DEFAULT'];

/** Tab 2: rules that pick the series when a number is issued, rank order, first match (API-A18). */
@Component({
  selector: 'app-series-rules-tab',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="hqs-note hqs-note--info">{{ t('staff.settings.rules.hint') }}</p>
    @for (g of groups(); track g.code) {
      <section class="hqs-card set-section" [attr.data-location]="g.code">
        <h2>
          {{ store.locationName(g.code) }}
          <span class="hqs-chip hqs-chip--neutral">{{ g.code }}</span>
          <button type="button" class="hqs-btn hqs-btn--ghost" data-action="add-rule" [disabled]="store.readOnly()" (click)="add(g.code)">
            <span class="hqs-icon" aria-hidden="true">add</span>
            <span>{{ t('staff.settings.rules.add') }}</span>
          </button>
        </h2>
        <div class="his-grid-wrap">
          <table class="his-grid his-grid--form">
            <thead>
              <tr>
                <th>{{ t('staff.settings.rules.rank') }}</th>
                <th>{{ t('staff.settings.rules.kind') }}</th>
                <th>{{ t('staff.settings.rules.series') }}</th>
                <th>{{ t('staff.settings.rules.values') }}</th>
                <th>{{ t('staff.settings.rules.message') }}</th>
                <th>{{ t('staff.settings.col.active') }}</th>
                <th>{{ t('staff.settings.col.note') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (r of g.rows; track r) {
                <tr [attr.data-rule]="r.id ?? 'new'" [attr.data-kind]="r.kind">
                  <td><input class="his-input w-xs" type="number" name="rank" [(ngModel)]="r.rank" [disabled]="store.readOnly()" /></td>
                  <td>
                    <select class="his-select w-sm" name="kind" [(ngModel)]="r.kind" [disabled]="store.readOnly()">
                      @for (k of kinds; track k) {
                        <option [value]="k">{{ t('staff.settings.kind.' + k) }}</option>
                      }
                    </select>
                  </td>
                  <td>
                    @if (r.kind !== 'REDIRECT') {
                      <select class="his-select w-sm" name="series_code" [(ngModel)]="r.series_code" [disabled]="store.readOnly()">
                        <option [ngValue]="null">—</option>
                        @for (s of seriesOf(g.code); track s.code) {
                          <option [ngValue]="s.code">{{ s.code }} · {{ store.name(s.name_bm, s.name_en) }}</option>
                        }
                      </select>
                    }
                  </td>
                  <td class="w-lg">
                    @if (r.kind !== 'DEFAULT') {
                      <input class="his-input" name="values" [(ngModel)]="r.valuesText" [disabled]="store.readOnly()"
                        [placeholder]="t('staff.settings.rules.values_hint')" />
                      <div class="set-chips">
                        @for (v of values(r); track $index) {
                          <span class="hqs-chip hqs-chip--neutral">{{ v }}</span>
                        }
                      </div>
                    }
                  </td>
                  <td class="w-lg">
                    @if (r.kind === 'REDIRECT') {
                      <input class="his-input" name="message_bm" placeholder="BM" [(ngModel)]="r.message_bm" [disabled]="store.readOnly()" />
                      <input class="his-input" name="message_en" placeholder="EN" [(ngModel)]="r.message_en" [disabled]="store.readOnly()" />
                    }
                  </td>
                  <td><input type="checkbox" name="active" [(ngModel)]="r.active" [disabled]="store.readOnly()" /></td>
                  <td><input class="his-input w-md" name="note" [(ngModel)]="r.note" [disabled]="store.readOnly()" /></td>
                  <td>
                    <div class="set-row-actions">
                      @if (r.confirmDelete) {
                        <span class="muted">{{ t('staff.settings.rules.confirm_delete') }}</span>
                        <button type="button" class="hqs-btn hqs-btn--danger" data-action="confirm-delete" [disabled]="store.busy()" (click)="remove(r)">
                          {{ t('staff.settings.yes') }}
                        </button>
                        <button type="button" class="hqs-btn hqs-btn--ghost" (click)="r.confirmDelete = false">{{ t('staff.settings.cancel') }}</button>
                      } @else {
                        <button type="button" class="hqs-btn hqs-btn--secondary" data-action="save" [disabled]="store.readOnly() || store.busy()" (click)="save(r)">
                          {{ t('staff.settings.save') }}
                        </button>
                        <button type="button" class="hqs-btn his-btn--neutral" data-action="delete" [disabled]="store.readOnly() || store.busy()" (click)="r.confirmDelete = true">
                          {{ t('staff.settings.delete') }}
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="8" class="empty">{{ t('staff.grid.empty') }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export class SeriesRulesTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(AdminApi);
  protected readonly t = inject(I18nService).t;
  protected readonly kinds = KINDS;

  /** Editable copies ordered by rank; reset whenever the snapshot reloads. */
  private readonly rows = linkedSignal<RuleDraft[]>(() =>
    [...(this.store.snapshot()?.series_rules ?? [])]
      .sort((a, b) => a.rank - b.rank)
      .map(({ values, ...rule }) => ({
        ...rule,
        series_code: rule.series_code ?? null,
        valuesText: (values ?? []).join(', '),
      })),
  );

  protected readonly groups = computed(() => {
    const rows = this.rows();
    return this.store
      .locationCodes(rows.map((r) => r.location_code))
      .map((code) => ({ code, rows: rows.filter((r) => r.location_code === code) }));
  });

  protected seriesOf(location: string) {
    return this.store.series().filter((s) => s.location_code === location);
  }

  protected values(row: RuleDraft): string[] {
    return splitList(row.valuesText);
  }

  protected add(location: string): void {
    const ranks = this.rows().filter((r) => r.location_code === location).map((r) => r.rank);
    this.rows.update((rows) => [
      ...rows,
      {
        location_code: location,
        kind: 'DEPARTMENT',
        series_code: null,
        valuesText: '',
        rank: Math.max(0, ...ranks) + 1,
        message_bm: null,
        message_en: null,
        active: true,
        note: null,
      },
    ]);
  }

  protected save(row: RuleDraft): void {
    const redirect = row.kind === 'REDIRECT';
    const body: Omit<TicketSeriesRuleConfig, 'id'> = {
      location_code: row.location_code,
      kind: row.kind,
      series_code: redirect ? null : row.series_code || null,
      values: row.kind === 'DEFAULT' ? [] : splitList(row.valuesText),
      rank: Number(row.rank),
      message_bm: redirect ? row.message_bm || null : null,
      message_en: redirect ? row.message_en || null : null,
      active: row.active,
      note: row.note || null,
    };
    const id = row.id;
    void this.store.save(() => (id ? this.api.updateSeriesRule(id, body) : this.api.createSeriesRule(body)));
  }

  protected remove(row: RuleDraft): void {
    const id = row.id;
    if (!id) {
      this.rows.update((rows) => rows.filter((r) => r !== row));
      return;
    }
    void this.store.save(() => this.api.deleteSeriesRule(id));
  }
}
