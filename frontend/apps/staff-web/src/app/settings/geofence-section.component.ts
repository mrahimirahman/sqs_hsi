import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GeofenceConfig, LocationCheckInApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { problemDetail, SettingsStore } from './settings.store';

interface Draft {
  enabled: boolean;
  latitude: string;
  longitude: string;
  radius: string;
}

/**
 * "Daftar masuk melalui lokasi" in Tetapan > Lokasi & aliran (API-A24): the facility centre, the radius (default
 * GEOFENCE_RADIUS_M) and the switch for phone check-in by location (API-P18), off by default. ADMIN edits;
 * MANAGEMENT reads. Loads its own data.
 */
@Component({
  selector: 'app-geofence-section',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card set-section" data-testid="geofence">
      <h2>{{ t('staff.settings.geofence.title') }}</h2>
      <p class="hqs-note hqs-note--info">{{ t('staff.settings.geofence.hint', { max: config()?.max_accuracy_m ?? 150 }) }}</p>
      @if (draft(); as d) {
        <div class="his-strip">
          <label>
            <span>{{ t('staff.settings.geofence.latitude') }}</span>
            <input class="his-input w-md" name="geo_lat" inputmode="decimal" data-field="latitude" [(ngModel)]="d.latitude" [disabled]="store.readOnly()" />
          </label>
          <label>
            <span>{{ t('staff.settings.geofence.longitude') }}</span>
            <input class="his-input w-md" name="geo_lng" inputmode="decimal" data-field="longitude" [(ngModel)]="d.longitude" [disabled]="store.readOnly()" />
          </label>
          <label>
            <span>{{ t('staff.settings.geofence.radius', { min: config()!.min_radius_m, max: config()!.max_radius_m }) }}</span>
            <input class="his-input w-sm" name="geo_radius" inputmode="numeric" data-field="radius" [(ngModel)]="d.radius" [disabled]="store.readOnly()" />
          </label>
          <label class="set-checks">
            <input type="checkbox" name="geo_enabled" data-field="enabled" [(ngModel)]="d.enabled" [disabled]="store.readOnly()" />
            {{ t('staff.settings.geofence.enabled') }}
          </label>
          <button type="button" class="hqs-btn hqs-btn--primary" data-action="save-geofence" [disabled]="store.readOnly() || store.busy()" (click)="save(d)">
            {{ t('staff.settings.save') }}
          </button>
        </div>
        <p class="hqs-muted">{{ t('staff.settings.geofence.approx') }}</p>
      } @else {
        <p class="hqs-muted">{{ t('staff.settings.loading') }}</p>
      }
    </section>
  `,
})
export class GeofenceSectionComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(LocationCheckInApi);
  protected readonly t = inject(I18nService).t;

  readonly config = signal<GeofenceConfig | null>(null);
  readonly draft = signal<Draft | null>(null);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      const c = await this.api.geofence();
      this.config.set(c);
      this.draft.set({
        enabled: c.enabled,
        latitude: c.latitude == null ? '' : String(c.latitude),
        longitude: c.longitude == null ? '' : String(c.longitude),
        radius: String(c.radius_m),
      });
    } catch (err) {
      this.store.fail(problemDetail(err));
    }
  }

  protected async save(d: Draft): Promise<void> {
    const c = this.config();
    const parsed = parseGeofence(d, c?.min_radius_m ?? 50, c?.max_radius_m ?? 2000);
    if (!parsed) {
      this.store.fail(this.t('staff.settings.geofence.invalid'));
      return;
    }
    const ok = await this.store.save(() => this.api.updateGeofence(parsed));
    if (ok) await this.load();
  }
}

/** Validated request or null: coordinates in range (both or neither), whole-number radius in range, a centre when on. */
export function parseGeofence(
  d: Draft,
  minRadius: number,
  maxRadius: number,
): { enabled: boolean; latitude?: number; longitude?: number; radius_m: number } | null {
  const lat = d.latitude.trim();
  const lng = d.longitude.trim();
  const radius = d.radius.trim();
  if (!/^\d+$/.test(radius)) return null;
  const r = Number(radius);
  if (r < minRadius || r > maxRadius) return null;
  if (!lat && !lng) return d.enabled ? null : { enabled: false, radius_m: r };
  const la = Number(lat);
  const lo = Number(lng);
  if (!lat || !lng || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  return { enabled: d.enabled, latitude: la, longitude: lo, radius_m: r };
}
