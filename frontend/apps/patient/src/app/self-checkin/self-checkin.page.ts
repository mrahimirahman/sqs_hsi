import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiError, LookupResponse, ProblemCodes, PublicVisitsApi } from '@hqs/api';
import { I18nService, Lang } from '@hqs/i18n';
import { LocationCheckinComponent } from '../location-checkin/location-checkin.component';

type Mode = 'mrn' | 'ic';

/**
 * SCR-10: the poster QR lands here with `?lokasi=REG-MAIN&kod=…`. The patient types the MRN or IC, sees today's
 * appointment, then checks in; where the location collects the fee the phone goes to iPayment and comes back on the
 * tracker (docs/spec/13, phone path). No kiosk, no account.
 */
@Component({
  selector: 'app-self-checkin-page',
  imports: [LocationCheckinComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap" data-testid="selfcheckin-page">
      <div class="top">
        <div class="pt-brand">
          <span class="pt-logo" aria-hidden="true"><span class="hqs-icon">local_hospital</span></span>
          <p class="pt-brand__text">{{ t('common.hospital') }} · {{ t('selfcheckin.title') }}</p>
        </div>
        <div class="hqs-lang hqs-lang--light pt-lang" role="group" aria-label="Language">
          <button type="button" [attr.aria-pressed]="i18n.lang() === 'ms'" (click)="setLang('ms')">BM</button>
          <button type="button" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')">EN</button>
        </div>
      </div>

      <div class="body">
        @if (!hasPoster) {
          <section class="hqs-card card">
            <span class="pt-tile" aria-hidden="true"><span class="hqs-icon">qr_code_scanner</span></span>
            <div class="head">
              <h1>{{ t('selfcheckin.no_poster.title') }}</h1>
              <p class="hqs-muted">{{ t('selfcheckin.no_poster.body') }}</p>
            </div>
          </section>
        } @else if (!result()) {
          <section class="hqs-card card card--lookup">
            <div class="head">
              <h1>{{ t('selfcheckin.title') }}</h1>
              <p class="hqs-muted">{{ t('selfcheckin.intro') }}</p>
              @if (groupToken) {
                <p class="hqs-chip hqs-chip--success" data-testid="family-mode">
                  <span class="hqs-icon" aria-hidden="true">family_restroom</span>
                  {{ t('selfcheckin.family_mode') }}
                </p>
              }
            </div>
            <div class="modes" role="radiogroup" [attr.aria-label]="t('selfcheckin.mode_label')">
              <label [class.on]="mode() === 'mrn'">
                <input type="radio" name="mode" value="mrn" [checked]="mode() === 'mrn'" (change)="setMode('mrn')" />
                <span>{{ t('selfcheckin.mode.mrn') }}</span>
              </label>
              <label [class.on]="mode() === 'ic'">
                <input type="radio" name="mode" value="ic" [checked]="mode() === 'ic'" (change)="setMode('ic')" />
                <span>{{ t('selfcheckin.mode.ic') }}</span>
              </label>
            </div>
            <label class="field">
              <span class="field__label">{{ t('selfcheckin.input_label.' + mode()) }}</span>
              <input
                class="hqs-input"
                data-testid="lookup-input"
                [class.invalid]="!!error()"
                [attr.aria-invalid]="error() ? 'true' : null"
                [attr.inputmode]="mode() === 'ic' ? 'numeric' : 'text'"
                autocapitalize="characters"
                [placeholder]="t('selfcheckin.placeholder.' + mode())"
                [value]="value()"
                (input)="value.set($any($event.target).value)"
                (keyup.enter)="lookup()"
              />
            </label>
            @if (error(); as e) {
              <div class="pt-msg">
                <span class="hqs-icon" aria-hidden="true">error</span>
                <p class="err" role="alert" data-testid="lookup-error">{{ e }}</p>
              </div>
            }
            <div class="actions">
              <button
                type="button"
                class="hqs-btn hqs-btn--primary hqs-btn--block"
                data-testid="lookup-submit"
                [attr.aria-busy]="busy()"
                [disabled]="busy() || !value().trim()"
                (click)="lookup()"
              >
                @if (busy()) {
                  <span class="hqs-icon pt-spin" aria-hidden="true">progress_activity</span>
                  {{ t('selfcheckin.searching') }}
                } @else {
                  <span class="hqs-icon" aria-hidden="true">search</span>
                  {{ t('selfcheckin.find') }}
                }
              </button>
            </div>
          </section>
          <p class="help">{{ t('selfcheckin.footer_help') }}</p>
        } @else {
          <section class="hqs-card card" data-testid="lookup-result">
            <div class="head">
              <p class="hqs-muted">{{ t('selfcheckin.location') }}</p>
              <h1>{{ i18n.lang() === 'ms' ? result()!.location.name_ms : result()!.location.name_en }}</h1>
            </div>
            <p class="who" data-testid="masked-name">{{ result()!.patient.masked_name }}</p>

            @if (result()!.appointments_today.length) {
              <div class="appts-block">
                <p class="hqs-muted">{{ t('selfcheckin.appointments') }}</p>
                <ul class="appts">
                  @for (a of result()!.appointments_today; track a.his_appt_id) {
                    <li>
                      <strong>{{ time(a.scheduled_at) }}</strong> {{ i18n.lang() === 'en' ? a.station?.name_en || a.station?.name : a.station?.name }}
                    </li>
                  }
                </ul>
              </div>
            }

            @if (result()!.series; as s) {
              <p class="series">
                <span
                  class="hqs-series hqs-series--solid badge"
                  [class.hqs-series--b]="s.code === 'B'"
                  [class.hqs-series--c]="s.code === 'C'"
                  >{{ s.code }}</span>
                <span>
                  {{ i18n.lang() === 'ms' ? s.name_ms : s.name_en }} ·
                  {{ i18n.lang() === 'ms' ? s.counters_ms : s.counters_en }}
                </span>
              </p>
            }

            @if (result()!.already_checked_in) {
              <div class="pt-msg pt-msg--box pt-msg--ok" role="status">
                <span class="hqs-icon" aria-hidden="true">check_circle</span>
                <p>{{ t('selfcheckin.already') }}</p>
              </div>
            } @else if (result()!.redirect; as r) {
              <div class="pt-msg pt-msg--box">
                <span class="hqs-icon" aria-hidden="true">error</span>
                <p class="err" role="alert">{{ i18n.lang() === 'ms' ? r.message_ms : r.message_en }}</p>
              </div>
            } @else {
              @if (result()!.declarable_categories?.length) {
                <div class="declare-block">
                  <p class="hqs-muted">{{ t('selfcheckin.declare') }}</p>
                  @for (c of result()!.declarable_categories; track c.code) {
                    <label class="declare">
                      <input type="checkbox" [checked]="declared().has(c.code)" (change)="toggleDeclared(c.code)" />
                      <span>{{ i18n.lang() === 'ms' ? c.label_ms : c.label_en }}</span>
                    </label>
                  }
                </div>
              }
              @if (result()!.location.self_payment) {
                <p class="hqs-muted" data-testid="fee-hint">{{ t('selfcheckin.fee_hint') }}</p>
              }
              @if (!result()!.eligible && result()!.opens_at) {
                <div class="pt-msg pt-msg--box pt-msg--amber">
                  <span class="hqs-icon" aria-hidden="true">schedule</span>
                  <p class="err" role="alert">{{ t('selfcheckin.opens_at', { time: time(result()!.opens_at) }) }}</p>
                </div>
              }
              @if (error(); as e) {
                <div class="pt-msg">
                  <span class="hqs-icon" aria-hidden="true">error</span>
                  <p class="err" role="alert" data-testid="lookup-error">{{ e }}</p>
                </div>
              }
            }

            <div class="actions">
              @if (result()!.already_checked_in) {
                @if (result()!.tracker_token) {
                  <button
                    type="button"
                    class="hqs-btn hqs-btn--primary hqs-btn--block"
                    data-testid="tracker-link"
                    (click)="openTracker(result()!.tracker_token)"
                  >
                    {{ t('selfcheckin.view_tracker') }}
                  </button>
                } @else {
                  <p class="hqs-muted" data-testid="already-hint">{{ t('selfcheckin.already_hint') }}</p>
                }
              } @else if (!result()!.redirect) {
                <button
                  type="button"
                  class="hqs-btn hqs-btn--primary hqs-btn--block"
                  data-testid="checkin-submit"
                  [attr.aria-busy]="busy()"
                  [disabled]="busy() || !canSubmit()"
                  (click)="checkIn()"
                >
                  @if (busy()) {
                    <span class="hqs-icon pt-spin" aria-hidden="true">progress_activity</span>
                  }
                  {{
                    busy()
                      ? t('selfcheckin.redirecting')
                      : t(result()!.location.self_payment ? 'selfcheckin.checkin_pay' : 'selfcheckin.checkin')
                  }}
                </button>
              }
              <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--block" (click)="reset()">
                {{ t('selfcheckin.back') }}
              </button>
            </div>
          </section>
          @if (result()!.lookup_token && !result()!.already_checked_in && !result()!.redirect) {
            <!-- API-P18: offered only while the facility switch is on and the window is open -->
            <app-location-checkin
              [token]="result()!.lookup_token!"
              [locationCode]="locationCode"
              [posterCode]="posterCode"
              [declaredCategories]="declaredList()"
            />
          }
        }
      </div>
    </main>
  `,
  styles: `
    .wrap {
      max-width: 480px;
      min-height: 100vh;
      min-height: 100dvh;
      margin: 0 auto;
      padding: calc(var(--hqs-space-lg) + env(safe-area-inset-top, 0px)) var(--hqs-gutter) 0;
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-lg);
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--hqs-space-sm);
    }
    .body {
      display: grid;
      gap: var(--hqs-space-lg);
      margin: auto 0;
      padding-bottom: calc(var(--hqs-space-lg) + env(safe-area-inset-bottom, 0px));
    }
    .card {
      display: grid;
      gap: var(--hqs-space-md);
      padding: var(--hqs-space-lg);
    }
    .card--lookup {
      gap: var(--hqs-space-lg);
    }
    .head {
      display: grid;
      gap: var(--hqs-space-xs);
    }
    h1 {
      font-size: 28px;
      font-weight: 700;
      line-height: 36px;
      letter-spacing: -0.01em;
      text-wrap: balance;
    }
    /* MRN | No. kad pengenalan segmented control; the real radios cover each segment */
    .modes {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--hqs-space-micro);
      padding: var(--hqs-space-micro);
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
    }
    .modes label {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: var(--hqs-touch);
      padding: 0 var(--hqs-space-sm);
      border-radius: var(--hqs-radius-sm);
      font-size: 16px;
      font-weight: 600;
      text-align: center;
      line-height: 1.25;
      color: var(--hqs-text);
      cursor: pointer;
      transition:
        background-color var(--hqs-ease-state),
        color var(--hqs-ease-state);
    }
    .modes label:hover {
      background: var(--hqs-surface);
    }
    .modes label.on {
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
    }
    .modes label:has(input:focus-visible) {
      outline: 3px solid var(--hqs-teal);
      outline-offset: 2px;
    }
    .modes input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    /* Input */
    .field {
      display: grid;
      gap: var(--hqs-space-xs);
    }
    .field__label {
      font-size: 16px;
      font-weight: 600;
      color: var(--hqs-text);
    }
    .hqs-input {
      width: 100%;
      min-height: var(--hqs-touch-kiosk);
      padding: var(--hqs-space-sm) var(--hqs-space-md);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      background: var(--hqs-surface);
      color: var(--hqs-text);
      font: inherit;
      font-size: 20px;
      font-weight: 600;
      letter-spacing: 0.02em;
      transition:
        border-color var(--hqs-ease-state),
        box-shadow var(--hqs-ease-state);
    }
    .hqs-input::placeholder {
      color: var(--hqs-muted);
      font-weight: 400;
    }
    .hqs-input:focus {
      outline: none;
      border-color: var(--hqs-teal);
      box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.2);
    }
    .hqs-input.invalid {
      border: 2px solid var(--hqs-danger);
      background: var(--hqs-danger-bg);
    }
    .hqs-input.invalid:focus {
      box-shadow: 0 0 0 3px rgba(180, 35, 24, 0.2);
    }

    /* Result details */
    .who {
      font-size: 18px;
      font-weight: 700;
      line-height: 26px;
      letter-spacing: 0.04em;
    }
    .appts-block {
      display: grid;
      gap: var(--hqs-space-xs);
      padding: var(--hqs-space-sm) 0;
      border-top: 1px solid var(--hqs-line);
      border-bottom: 1px solid var(--hqs-line);
    }
    .appts {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: var(--hqs-space-micro);
      font-size: 18px;
      font-weight: 600;
      line-height: 26px;
    }
    .appts strong {
      font-variant-numeric: tabular-nums;
    }
    .series {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-sm);
      font-size: 16px;
    }
    .badge {
      flex: none;
      justify-content: center;
      min-width: 36px;
    }
    .declare-block {
      display: grid;
      gap: var(--hqs-space-xs);
    }
    .declare {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-sm);
      min-height: var(--hqs-touch);
      padding: var(--hqs-space-xs) var(--hqs-space-sm);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      background: var(--hqs-bg);
      font-size: 16px;
      cursor: pointer;
    }
    .declare input {
      flex: none;
      width: 24px;
      height: 24px;
      margin: 0;
      accent-color: var(--hqs-teal);
    }

    /* Actions: sticky at the bottom of the screen on phones */
    .actions {
      position: sticky;
      bottom: 0;
      z-index: 2;
      display: grid;
      gap: var(--hqs-space-sm);
      margin: 0 calc(-1 * var(--hqs-space-lg)) calc(-1 * var(--hqs-space-lg));
      padding: var(--hqs-space-md) var(--hqs-space-lg)
        calc(var(--hqs-space-md) + env(safe-area-inset-bottom, 0px));
      background: var(--hqs-surface);
      border-top: 1px solid var(--hqs-line);
      border-radius: 0 0 var(--hqs-radius-lg) var(--hqs-radius-lg);
    }
    .help {
      text-align: center;
      font-size: 16px;
      color: var(--hqs-muted);
      padding: 0 var(--hqs-space-sm);
      text-wrap: pretty;
    }
    @media (min-width: 768px) {
      .wrap {
        max-width: 560px;
      }
      .actions {
        position: static;
        margin: 0;
        padding: var(--hqs-space-xs) 0 0;
        border-top: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .modes label,
      .hqs-input {
        transition: none;
      }
    }
  `,
})
export class SelfCheckinPage {
  private readonly api = inject(PublicVisitsApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  protected readonly locationCode = (this.route.snapshot.queryParamMap.get('lokasi') ?? '').trim().toUpperCase();
  protected readonly posterCode = (this.route.snapshot.queryParamMap.get('kod') ?? '').trim();
  protected readonly hasPoster = !!this.locationCode && !!this.posterCode;
  /** REQ-62: "Tambah ahli keluarga" from a tracker: the first member's token; the new visit joins their group. */
  protected readonly groupToken = (this.route.snapshot.queryParamMap.get('kumpulan') ?? '').trim() || null;

  protected readonly mode = signal<Mode>('mrn');
  protected readonly value = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<LookupResponse | null>(null);
  protected readonly declared = signal<Set<string>>(new Set());

  protected readonly declaredList = computed(() => [...this.declared()]);

  protected readonly canSubmit = computed(() => {
    const r = this.result();
    return !!r && r.eligible && !r.already_checked_in && !r.redirect && !!r.lookup_token;
  });

  protected setLang(lang: Lang): void {
    this.i18n.setLang(lang);
  }

  protected setMode(mode: Mode): void {
    this.mode.set(mode);
    this.error.set(null);
  }

  protected toggleDeclared(code: string): void {
    const next = new Set(this.declared());
    if (next.has(code)) next.delete(code);
    else next.add(code);
    this.declared.set(next);
  }

  protected reset(): void {
    this.result.set(null);
    this.error.set(null);
    this.declared.set(new Set());
  }

  protected async lookup(): Promise<void> {
    const typed = this.value().trim();
    if (!typed || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.api.lookup({
        location_code: this.locationCode,
        poster_code: this.posterCode,
        [this.mode()]: typed,
        language: this.i18n.lang(),
      });
      this.result.set(res);
      try {
        // the tracker's "Tambah ahli keluarga" reopens this page with the same poster (REQ-62)
        sessionStorage.setItem('hqs.poster', JSON.stringify({ lokasi: this.locationCode, kod: this.posterCode }));
      } catch {
        /* private mode: the button simply does not appear */
      }
    } catch (e) {
      this.error.set(this.describe(ApiError.from(e)));
    } finally {
      this.busy.set(false);
    }
  }

  protected async checkIn(): Promise<void> {
    const r = this.result();
    if (!r?.lookup_token || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.api.selfCheckIn({
        lookup_token: r.lookup_token,
        location_code: this.locationCode,
        poster_code: this.posterCode,
        language: this.i18n.lang(),
        declared_categories: [...this.declared()],
        ...(this.groupToken ? { group_token: this.groupToken } : {}),
      });
      if (res.ticket && res.tracker_token) {
        // 201: number issued (exempt, or no fee at this location) → straight to the tracker
        await this.router.navigateByUrl('/t/' + encodeURIComponent(res.tracker_token));
        return;
      }
      if (res.payment?.pay_url) {
        // 202: pay on this phone; iPayment sends the phone back to API-P13, which lands on the tracker
        window.location.assign(res.payment.pay_url);
        return;
      }
      this.error.set(this.t('selfcheckin.error.network'));
      this.busy.set(false);
    } catch (e) {
      const err = ApiError.from(e);
      if (err.is(ProblemCodes.AlreadyCheckedIn) && err.problem.tracker_token) {
        await this.router.navigateByUrl('/t/' + encodeURIComponent(err.problem.tracker_token));
        return;
      }
      this.error.set(this.describe(err));
      this.busy.set(false);
    }
  }

  protected openTracker(token?: string | null): void {
    if (token) void this.router.navigateByUrl('/t/' + encodeURIComponent(token));
  }

  protected time(iso?: string | null): string {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString(this.i18n.lang() === 'ms' ? 'ms-MY' : 'en-MY', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private describe(err: ApiError): string {
    if (err.is(ProblemCodes.NotFound)) return this.t('selfcheckin.error.not_found');
    if (err.is(ProblemCodes.AlreadyCheckedIn)) return this.t('selfcheckin.already') + ' ' + this.t('selfcheckin.already_hint');
    if (err.is('TOO_MANY_ATTEMPTS')) return this.t('selfcheckin.error.too_many');
    if (err.status === 403) return this.t('selfcheckin.error.bad_poster');
    if (err.is('COUNTER_REQUIRED')) return this.t('selfcheckin.error.counter_required');
    if (err.is(ProblemCodes.BeforeWindow)) {
      return this.t('selfcheckin.opens_at', { time: this.time(err.problem.opens_at) });
    }
    if (err.is(ProblemCodes.Network)) return this.t('selfcheckin.error.network');
    return err.message;
  }
}
