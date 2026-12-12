import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, PriorityCategoryConfig } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { SettingsStore } from './settings.store';

type CategoryDraft = PriorityCategoryConfig & { isNew?: boolean };

const CATEGORY_CODE = /^[A-Z][A-Z0-9_]{1,31}$/;

/** Tab 4: priority categories, their weight in clinics and how they are known (API-A04). */
@Component({
  selector: 'app-categories-tab',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card set-section">
      <h2>
        {{ t('staff.settings.tab.categories') }}
        <button type="button" class="hqs-btn hqs-btn--ghost" data-action="add-category" [disabled]="store.readOnly()" (click)="add()">
          <span class="hqs-icon" aria-hidden="true">add</span>
          <span>{{ t('staff.settings.categories.add') }}</span>
        </button>
      </h2>
      <p class="hqs-muted">{{ t('staff.settings.categories.hint') }}</p>
      <div class="his-grid-wrap">
        <table class="his-grid his-grid--form">
          <thead>
            <tr>
              <th>{{ t('staff.settings.col.code') }}</th>
              <th>{{ t('staff.settings.col.label_bm') }}</th>
              <th>{{ t('staff.settings.col.label_en') }}</th>
              <th>{{ t('staff.settings.categories.weight') }}</th>
              <th>{{ t('staff.settings.categories.rank') }}</th>
              <th>{{ t('staff.settings.categories.min_age') }}</th>
              <th>{{ t('staff.settings.categories.citizen_only') }}</th>
              <th>{{ t('staff.settings.categories.his_flag') }}</th>
              <th>{{ t('staff.settings.categories.declarable') }}</th>
              <th>{{ t('staff.settings.categories.requires_proof') }}</th>
              <th>{{ t('staff.settings.col.active') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (c of rows(); track c) {
              <tr [attr.data-category]="c.isNew ? 'new' : c.code">
                <td>
                  @if (c.isNew) {
                    <input class="his-input w-sm" name="code" [(ngModel)]="c.code" [disabled]="store.readOnly()" />
                  } @else {
                    <span class="code">{{ c.code }}</span>
                    @if (c.source) {
                      <div class="muted">{{ c.source }}</div>
                    }
                  }
                </td>
                <td><input class="his-input w-md" name="label_bm" [(ngModel)]="c.label_bm" [disabled]="store.readOnly()" /></td>
                <td><input class="his-input w-md" name="label_en" [(ngModel)]="c.label_en" [disabled]="store.readOnly()" /></td>
                <td>
                  <input class="his-input w-xs" type="number" name="weight" min="0.1" max="9.99" step="0.01" [(ngModel)]="c.weight" [disabled]="store.readOnly()" />
                </td>
                <td><input class="his-input w-xs" type="number" name="rank" [(ngModel)]="c.rank" [disabled]="store.readOnly()" /></td>
                <td><input class="his-input w-xs" type="number" name="min_age" min="0" [(ngModel)]="c.min_age" [disabled]="store.readOnly()" /></td>
                <td><input type="checkbox" name="citizen_only" [(ngModel)]="c.citizen_only" [disabled]="store.readOnly()" /></td>
                <td><input class="his-input w-sm" name="his_flag" [(ngModel)]="c.his_flag" [disabled]="store.readOnly()" /></td>
                <td><input type="checkbox" name="declarable" [(ngModel)]="c.declarable" [disabled]="store.readOnly()" /></td>
                <td><input type="checkbox" name="requires_proof" [(ngModel)]="c.requires_proof" [disabled]="store.readOnly()" /></td>
                <td><input type="checkbox" name="active" [(ngModel)]="c.active" [disabled]="store.readOnly()" /></td>
                <td>
                  <div class="set-row-actions">
                    <button type="button" class="hqs-btn hqs-btn--secondary" data-action="save" [disabled]="store.readOnly() || store.busy()" (click)="save(c)">
                      {{ t('staff.settings.save') }}
                    </button>
                    @if (c.isNew) {
                      <button type="button" class="hqs-btn hqs-btn--ghost" (click)="discard(c)">{{ t('staff.settings.cancel') }}</button>
                    }
                  </div>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class CategoriesTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(AdminApi);
  protected readonly t = inject(I18nService).t;

  protected readonly rows = linkedSignal<CategoryDraft[]>(() => this.store.categories().map((c) => ({ ...c })));

  protected add(): void {
    const rank = Math.max(0, ...this.rows().map((c) => c.rank)) + 1;
    this.rows.update((rows) => [
      ...rows,
      {
        isNew: true,
        code: '',
        weight: 1,
        min_age: null,
        citizen_only: false,
        his_flag: null,
        declarable: true,
        requires_proof: true,
        rank,
        label_bm: '',
        label_en: '',
        active: true,
      },
    ]);
  }

  protected discard(row: CategoryDraft): void {
    this.rows.update((rows) => rows.filter((r) => r !== row));
  }

  protected save(row: CategoryDraft): void {
    const code = (row.code ?? '').trim().toUpperCase();
    if (!CATEGORY_CODE.test(code)) {
      this.store.fail(this.t('staff.settings.categories.code_invalid'));
      return;
    }
    const weight = Number(row.weight);
    if (!(weight >= 0.1 && weight <= 9.99)) {
      this.store.fail(this.t('staff.settings.categories.weight_invalid'));
      return;
    }
    row.code = code;
    const minAge = row.min_age === null || row.min_age === undefined || String(row.min_age) === '' ? null : Number(row.min_age);
    void this.store.save(() =>
      this.api.putCategory(code, {
        weight,
        source: row.source,
        min_age: minAge,
        citizen_only: row.citizen_only,
        his_flag: row.his_flag || null,
        declarable: row.declarable,
        requires_proof: row.requires_proof,
        rank: Number(row.rank),
        label_bm: row.label_bm || null,
        label_en: row.label_en || null,
        active: row.active,
      }),
    );
  }
}
