import { JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, FacilityNumbering, IssuingLocationConfig, JourneyRuleConfig } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { GeofenceSectionComponent } from './geofence-section.component';
import { SettingsStore } from './settings.store';

type LocationDraft = IssuingLocationConfig & { isNew?: boolean };

const LOCATION_CODE = /^[A-Z0-9_-]{1,32}$/;

/**
 * Tab 5: issuing locations (API-A16), the facility's numbering defaults (API-A01), the geofence of phone check-in by
 * location (API-A24) and the journey
 * rules (API-A03). The FIRST rule is "registration counter first" and is highlighted.
 */
@Component({
  selector: 'app-locations-tab',
  imports: [FormsModule, JsonPipe, GeofenceSectionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card set-section">
      <h2>
        {{ t('staff.settings.locations.title') }}
        <button type="button" class="hqs-btn hqs-btn--ghost" data-action="add-location" [disabled]="store.readOnly()" (click)="add()">
          <span class="hqs-icon" aria-hidden="true">add</span>
          <span>{{ t('staff.settings.locations.add') }}</span>
        </button>
      </h2>
      <div class="his-grid-wrap">
        <table class="his-grid his-grid--form">
          <thead>
            <tr>
              <th>{{ t('staff.settings.col.code') }}</th>
              <th>{{ t('staff.settings.col.name_bm') }}</th>
              <th>{{ t('staff.settings.col.name_en') }}</th>
              <th>{{ t('staff.settings.locations.own_numbering') }}</th>
              <th>{{ t('staff.settings.locations.self_payment') }}</th>
              <th>{{ t('staff.settings.col.active') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (l of locations(); track l) {
              <tr [attr.data-location-row]="l.isNew ? 'new' : l.code">
                <td>
                  @if (l.isNew) {
                    <input class="his-input w-sm" name="code" [(ngModel)]="l.code" [disabled]="store.readOnly()" />
                  } @else {
                    <span class="code">{{ l.code }}</span>
                  }
                </td>
                <td><input class="his-input w-md" name="name_bm" [(ngModel)]="l.name_bm" [disabled]="store.readOnly()" /></td>
                <td><input class="his-input w-md" name="name_en" [(ngModel)]="l.name_en" [disabled]="store.readOnly()" /></td>
                <td><input type="checkbox" name="own_numbering" [(ngModel)]="l.own_numbering" [disabled]="store.readOnly()" /></td>
                <td><input type="checkbox" name="self_payment_enabled" [(ngModel)]="l.self_payment_enabled" [disabled]="store.readOnly()" data-testid="self-payment" /></td>
                <td><input type="checkbox" name="active" [(ngModel)]="l.active" [disabled]="store.readOnly()" /></td>
                <td>
                  <div class="set-row-actions">
                    <button type="button" class="hqs-btn hqs-btn--secondary" data-action="save" [disabled]="store.readOnly() || store.busy()" (click)="saveLocation(l)">
                      {{ t('staff.settings.save') }}
                    </button>
                    @if (l.isNew) {
                      <button type="button" class="hqs-btn hqs-btn--ghost" (click)="discard(l)">{{ t('staff.settings.cancel') }}</button>
                    }
                  </div>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (facility(); as f) {
      <section class="hqs-card set-section" data-testid="facility">
        <h2>{{ t('staff.settings.facility.title') }} <span class="hqs-chip hqs-chip--neutral">{{ f.code }}</span></h2>
        <div class="his-strip">
          <label>
            <span>{{ t('staff.settings.facility.default_location') }}</span>
            <select class="his-select" name="default_location" [(ngModel)]="f.default_location" [disabled]="store.readOnly()">
              <option [ngValue]="null">—</option>
              @for (l of store.locations(); track l.code) {
                <option [ngValue]="l.code">{{ l.code }} · {{ store.name(l.name_bm, l.name_en) }}</option>
              }
            </select>
          </label>
          <label>
            <span>{{ t('staff.settings.facility.ticket_scope') }}</span>
            <select class="his-select" name="ticket_scope" [(ngModel)]="f.ticket_scope" [disabled]="store.readOnly()">
              <option value="FACILITY">{{ t('staff.settings.scope.FACILITY') }}</option>
              <option value="STATION">{{ t('staff.settings.scope.STATION') }}</option>
            </select>
          </label>
          <button type="button" class="hqs-btn hqs-btn--primary" data-action="save-facility" [disabled]="store.readOnly() || store.busy()" (click)="saveFacility(f)">
            {{ t('staff.settings.save') }}
          </button>
        </div>
      </section>
    }

    <app-geofence-section />

    <section class="hqs-card set-section">
      <h2>{{ t('staff.settings.journey.title') }}</h2>
      <div class="his-grid-wrap">
        <table class="his-grid his-grid--form">
          <thead>
            <tr>
              <th>{{ t('staff.settings.journey.type') }}</th>
              <th>{{ t('staff.settings.journey.priority') }}</th>
              <th>{{ t('staff.settings.col.note') }}</th>
              <th>{{ t('staff.settings.journey.config') }}</th>
              <th>{{ t('staff.settings.col.active') }}</th>
            </tr>
          </thead>
          <tbody>
            @for (r of rules(); track r.id) {
              <tr [class.is-highlight]="r.type === 'FIRST'" [attr.data-journey-rule]="r.type">
                <td>
                  <span class="code">{{ r.type }}</span>
                  @if (r.type === 'FIRST') {
                    <div class="muted" data-testid="first-rule">{{ t('staff.settings.journey.first') }}</div>
                  }
                </td>
                <td>{{ r.priority }}</td>
                <td>{{ r.note || '—' }}</td>
                <td><pre>{{ r.config | json }}</pre></td>
                <td>
                  <div class="set-checks">
                    <label>
                      <input type="checkbox" [checked]="r.active" [disabled]="store.readOnly() || store.busy()" (change)="toggleRule(r, $event)" />
                      {{ t(r.active ? 'staff.settings.on' : 'staff.settings.off') }}
                    </label>
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="empty">{{ t('staff.grid.empty') }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class LocationsTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(AdminApi);
  protected readonly t = inject(I18nService).t;

  protected readonly locations = linkedSignal<LocationDraft[]>(() => this.store.locations().map((l) => ({ ...l })));

  protected readonly facility = linkedSignal<FacilityNumbering | null>(() => {
    const f = this.store.snapshot()?.facility;
    return f ? { ...f, default_location: f.default_location ?? null } : null;
  });

  /** FIRST (registration counter first) on top, then by priority. */
  protected readonly rules = computed<JourneyRuleConfig[]>(() =>
    [...(this.store.snapshot()?.rules ?? [])].sort(
      (a, b) => Number(b.type === 'FIRST') - Number(a.type === 'FIRST') || a.priority - b.priority,
    ),
  );

  protected add(): void {
    this.locations.update((rows) => [
      ...rows,
      { isNew: true, code: '', name_bm: '', name_en: '', own_numbering: false, active: true },
    ]);
  }

  protected discard(row: LocationDraft): void {
    this.locations.update((rows) => rows.filter((r) => r !== row));
  }

  protected saveLocation(row: LocationDraft): void {
    const code = (row.code ?? '').trim().toUpperCase();
    if (!LOCATION_CODE.test(code)) {
      this.store.fail(this.t('staff.settings.locations.code_invalid'));
      return;
    }
    row.code = code;
    void this.store.save(() =>
      this.api.putLocation(code, {
        name_bm: row.name_bm,
        name_en: row.name_en,
        own_numbering: row.own_numbering,
        active: row.active,
        self_payment_enabled: row.self_payment_enabled ?? false,
      }),
    );
  }

  protected saveFacility(f: FacilityNumbering): void {
    void this.store.save(() =>
      this.api.updateFacility({ default_location: f.default_location ?? null, ticket_scope: f.ticket_scope }),
    );
  }

  protected async toggleRule(rule: JourneyRuleConfig, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const active = input.checked;
    const ok = await this.store.save(() => this.api.putRule(rule.id, { active }));
    if (!ok) input.checked = rule.active;
  }
}
