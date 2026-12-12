import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  ApiError,
  LocationCheckInApi,
  LocationCheckInCodes,
  LocationCheckInStatus,
  ProblemCodes,
  SelfCheckInResponse,
} from '@hqs/api';
import { I18nService } from '@hqs/i18n';

export type GeoState =
  | 'idle'
  | 'asking'
  | 'sending'
  | 'too_far'
  | 'low_accuracy'
  | 'denied'
  | 'unavailable'
  | 'disabled'
  | 'error';

/** Fallback when the server did not send its limit (API-P18 `max_accuracy_m`). */
const DEFAULT_MAX_ACCURACY_M = 150;
/** One fix only; never `watchPosition`. */
export const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 };

/**
 * "Daftar masuk sekarang — anda di hospital" (API-P18, docs/spec/08 §4): phone check-in by location for a patient
 * whose check-in window is open. The consent line is shown before the browser asks for permission; pressing the
 * button takes one high-accuracy fix (never continuous tracking) and sends it once; the server decides and keeps
 * no coordinates. Hidden while the facility switch is off, the window is closed or the visit is already checked in.
 * Used on the `/daftar` result (lookup token + poster) and on the tracker of a PLANNED visit (tracker token).
 */
@Component({
  selector: 'app-location-checkin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (offered()) {
      <section class="hqs-card geo" data-testid="geo-checkin">
        <span class="pt-tile" aria-hidden="true"><span class="hqs-icon">location_on</span></span>
        <div class="geo__text">
          <h2>{{ t('geocheckin.title') }}</h2>
          <p class="hqs-muted" data-testid="geo-consent">{{ t('geocheckin.consent') }}</p>
        </div>

        @switch (state()) {
          @case ('too_far') {
            <div class="pt-msg pt-msg--box pt-msg--amber geo__msg" role="alert" data-testid="geo-too-far">
              <span class="hqs-icon" aria-hidden="true">wrong_location</span>
              <p>{{ t('geocheckin.too_far', { distance: distanceText(), radius: radius() }) }}</p>
            </div>
          }
          @case ('low_accuracy') {
            <div class="pt-msg pt-msg--box pt-msg--amber geo__msg" role="alert" data-testid="geo-low-accuracy">
              <span class="hqs-icon" aria-hidden="true">location_searching</span>
              <p>{{ t('geocheckin.low_accuracy', { accuracy: accuracy() }) }}</p>
            </div>
          }
          @case ('denied') {
            <div class="pt-msg pt-msg--box geo__msg" role="alert" data-testid="geo-denied">
              <span class="hqs-icon" aria-hidden="true">location_disabled</span>
              <p>{{ t('geocheckin.denied') }}</p>
            </div>
          }
          @case ('unavailable') {
            <div class="pt-msg pt-msg--box geo__msg" role="alert" data-testid="geo-unavailable">
              <span class="hqs-icon" aria-hidden="true">location_disabled</span>
              <p>{{ t('geocheckin.unavailable') }}</p>
            </div>
          }
          @case ('disabled') {
            <div class="pt-msg pt-msg--box geo__msg" role="alert" data-testid="geo-disabled">
              <span class="hqs-icon" aria-hidden="true">error</span>
              <p>{{ t('geocheckin.disabled') }}</p>
            </div>
          }
          @case ('error') {
            <div class="pt-msg pt-msg--box geo__msg" role="alert" data-testid="geo-error">
              <span class="hqs-icon" aria-hidden="true">error</span>
              <p>{{ message() || t('geocheckin.error') }}</p>
            </div>
          }
        }

        @if (state() !== 'denied' && state() !== 'disabled') {
          <button
            type="button"
            class="hqs-btn hqs-btn--primary hqs-btn--block geo__btn"
            data-testid="geo-submit"
            [disabled]="busy()"
            [attr.aria-busy]="busy()"
            (click)="start()"
          >
            @if (busy()) {
              <span class="hqs-icon pt-spin" aria-hidden="true">progress_activity</span>
              {{ t(state() === 'asking' ? 'geocheckin.asking' : 'geocheckin.sending') }}
            } @else {
              <span class="hqs-icon" aria-hidden="true">{{ retryable() ? 'refresh' : 'my_location' }}</span>
              {{ retryable() ? t('geocheckin.retry') : t('geocheckin.button') }}
            }
          </button>
        }
      </section>
    }
  `,
  styles: `
    .geo {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--hqs-space-sm) var(--hqs-space-md);
      align-items: start;
      padding: var(--hqs-space-lg);
    }
    .geo__text {
      display: grid;
      gap: var(--hqs-space-micro);
    }
    .geo h2 {
      font-size: 18px;
      font-weight: 600;
      line-height: 26px;
    }
    .geo p {
      font-size: 16px;
      line-height: 24px;
    }
    .geo__msg,
    .geo__btn {
      grid-column: 1 / -1;
    }
  `,
})
export class LocationCheckinComponent {
  private readonly api = inject(LocationCheckInApi);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  /** Lookup token (pa_, `/daftar`) or the tracker token of a PLANNED visit. */
  readonly token = input.required<string>();
  /** From the poster on `/daftar`; absent on the tracker. */
  readonly locationCode = input<string | null>(null);
  readonly posterCode = input<string | null>(null);
  readonly declaredCategories = input<string[]>([]);

  readonly status = signal<LocationCheckInStatus | null>(null);
  readonly state = signal<GeoState>('idle');
  protected readonly distance = signal(0);
  protected readonly accuracy = signal(0);
  protected readonly message = signal<string | null>(null);

  readonly offered = computed(() => {
    const s = this.status();
    return !!s && s.enabled && s.eligible && !s.already_checked_in;
  });
  protected readonly busy = computed(() => this.state() === 'asking' || this.state() === 'sending');
  protected readonly retryable = computed(() =>
    ['too_far', 'low_accuracy', 'unavailable', 'error'].includes(this.state()),
  );
  protected readonly radius = computed(() => this.status()?.radius_m ?? 300);
  protected readonly distanceText = computed(() => {
    const m = this.distance();
    return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
  });

  constructor() {
    effect(() => {
      const token = this.token();
      this.state.set('idle');
      this.status.set(null);
      if (token) void this.load(token);
    });
  }

  private async load(token: string): Promise<void> {
    try {
      const status = await this.api.status(token);
      if (token === this.token()) this.status.set(status);
    } catch {
      // not offered: the rest of the page still works (kiosk, counter, poster check-in)
    }
  }

  /** The button press is the consent: one fix, high accuracy, then one request. */
  async start(): Promise<void> {
    if (this.busy()) return;
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo) {
      this.state.set('unavailable');
      return;
    }
    this.message.set(null);
    this.state.set('asking');
    let position: GeolocationPosition;
    try {
      position = await new Promise<GeolocationPosition>((resolve, reject) =>
        geo.getCurrentPosition(resolve, reject, GEO_OPTIONS),
      );
    } catch (e) {
      const code = (e as GeolocationPositionError | undefined)?.code;
      this.state.set(code === 1 ? 'denied' : 'unavailable');
      return;
    }
    const { latitude, longitude, accuracy } = position.coords;
    const max = this.status()?.max_accuracy_m ?? DEFAULT_MAX_ACCURACY_M;
    if (!(accuracy > 0) || accuracy > max) {
      // not worth sending: the server would refuse it too
      this.accuracy.set(Math.ceil((accuracy || 0) / 10) * 10);
      this.state.set('low_accuracy');
      return;
    }
    this.state.set('sending');
    try {
      const res = await this.api.checkIn(this.token(), {
        latitude,
        longitude,
        accuracy_m: accuracy,
        language: this.i18n.lang(),
        declared_categories: this.declaredCategories(),
        location_code: this.locationCode() || undefined,
        poster_code: this.posterCode() || undefined,
      });
      await this.done(res);
    } catch (e) {
      await this.fail(ApiError.from(e));
    }
  }

  private async done(res: SelfCheckInResponse): Promise<void> {
    if (res.ticket && res.tracker_token) {
      await this.router.navigateByUrl('/t/' + encodeURIComponent(res.tracker_token));
      return;
    }
    if (res.payment?.pay_url) {
      // 202: pay on this phone, as on the poster path; iPayment returns to the tracker (API-P13)
      this.openPayment(res.payment.pay_url);
      return;
    }
    this.state.set('error');
  }

  /** Separate so tests can replace it. */
  openPayment(url: string): void {
    window.location.assign(url);
  }

  private async fail(err: ApiError): Promise<void> {
    const extra = err.problem as unknown as Record<string, unknown>;
    if (err.is(LocationCheckInCodes.OutsideGeofence)) {
      this.distance.set(Number(extra['distance_m']) || 0);
      this.state.set('too_far');
    } else if (err.is(LocationCheckInCodes.LowAccuracy)) {
      this.accuracy.set(Number(extra['accuracy_m']) || 0);
      this.state.set('low_accuracy');
    } else if (err.is(LocationCheckInCodes.GeofenceDisabled)) {
      this.state.set('disabled');
    } else if (err.is(ProblemCodes.AlreadyCheckedIn) && err.problem.tracker_token) {
      await this.router.navigateByUrl('/t/' + encodeURIComponent(err.problem.tracker_token));
    } else {
      this.message.set(err.is(ProblemCodes.Network) ? null : err.problem.detail || null);
      this.state.set('error');
    }
  }
}
