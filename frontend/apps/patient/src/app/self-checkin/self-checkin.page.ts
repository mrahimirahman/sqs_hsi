import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiError, LookupResponse, ProblemCodes, PublicVisitsApi } from '@hqs/api';
import { I18nService, Lang } from '@hqs/i18n';

type Mode = 'mrn' | 'ic';

/**
 * SCR-10: the poster QR lands here with `?lokasi=REG-MAIN&kod=…`. The patient types the MRN or IC, sees today's
 * appointment, then checks in; where the location collects the fee the phone goes to iPayment and comes back on the
 * tracker (docs/spec/13, phone path). No kiosk, no account.
 */
@Component({
  selector: 'app-self-checkin-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap" data-testid="selfcheckin-page">
      <div class="top">
        <p class="brand">{{ t('common.hospital') }} · {{ t('selfcheckin.title') }}</p>
        <div class="hqs-lang" role="group" aria-label="Language">
          <button type="button" [attr.aria-pressed]="i18n.lang() === 'ms'" (click)="setLang('ms')">BM</button>
          <button type="button" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')">EN</button>
        </div>
      </div>

      @if (!hasPoster) {
        <section class="hqs-card">
          <h1>{{ t('selfcheckin.no_poster.title') }}</h1>
          <p class="hqs-muted">{{ t('selfcheckin.no_poster.body') }}</p>
        </section>
      } @else if (!result()) {
        <section class="hqs-card">
          <h1>{{ t('selfcheckin.title') }}</h1>
          <p class="hqs-muted">{{ t('selfcheckin.intro') }}</p>
          <div class="modes" role="radiogroup">
            <label [class.on]="mode() === 'mrn'">
              <input type="radio" name="mode" value="mrn" [checked]="mode() === 'mrn'" (change)="setMode('mrn')" />
              {{ t('selfcheckin.mode.mrn') }}
            </label>
            <label [class.on]="mode() === 'ic'">
              <input type="radio" name="mode" value="ic" [checked]="mode() === 'ic'" (change)="setMode('ic')" />
              {{ t('selfcheckin.mode.ic') }}
            </label>
          </div>
          <input
            class="hqs-input"
            data-testid="lookup-input"
            [attr.inputmode]="mode() === 'ic' ? 'numeric' : 'text'"
            autocapitalize="characters"
            [placeholder]="t('selfcheckin.placeholder.' + mode())"
            [value]="value()"
            (input)="value.set($any($event.target).value)"
            (keyup.enter)="lookup()"
          />
          @if (error(); as e) {
            <p class="err" role="alert" data-testid="lookup-error">{{ e }}</p>
          }
          <button
            type="button"
            class="hqs-btn hqs-btn--primary"
            data-testid="lookup-submit"
            [disabled]="busy() || !value().trim()"
            (click)="lookup()"
          >
            {{ busy() ? '…' : t('selfcheckin.find') }}
          </button>
        </section>
      } @else {
        <section class="hqs-card" data-testid="lookup-result">
          <p class="hqs-muted">{{ t('selfcheckin.location') }}</p>
          <h1>{{ i18n.lang() === 'ms' ? result()!.location.name_ms : result()!.location.name_en }}</h1>
          <p class="who" data-testid="masked-name">{{ result()!.patient.masked_name }}</p>

          @if (result()!.appointments_today.length) {
            <p class="hqs-muted">{{ t('selfcheckin.appointments') }}</p>
            <ul class="appts">
              @for (a of result()!.appointments_today; track a.his_appt_id) {
                <li>
                  <strong>{{ time(a.scheduled_at) }}</strong> {{ a.station?.name }}
                </li>
              }
            </ul>
          }

          @if (result()!.series; as s) {
            <p class="series">
              {{ i18n.lang() === 'ms' ? s.name_ms : s.name_en }} ·
              {{ i18n.lang() === 'ms' ? s.counters_ms : s.counters_en }}
            </p>
          }

          @if (result()!.already_checked_in) {
            <p class="hqs-muted">{{ t('selfcheckin.already') }}</p>
            <button
              type="button"
              class="hqs-btn hqs-btn--primary"
              data-testid="tracker-link"
              (click)="openTracker(result()!.tracker_token)"
            >
              {{ t('selfcheckin.view_tracker') }}
            </button>
          } @else if (result()!.redirect; as r) {
            <p class="err" role="alert">{{ i18n.lang() === 'ms' ? r.message_ms : r.message_en }}</p>
          } @else {
            @if (result()!.declarable_categories?.length) {
              <p class="hqs-muted">{{ t('selfcheckin.declare') }}</p>
              @for (c of result()!.declarable_categories; track c.code) {
                <label class="declare">
                  <input type="checkbox" [checked]="declared().has(c.code)" (change)="toggleDeclared(c.code)" />
                  {{ i18n.lang() === 'ms' ? c.label_ms : c.label_en }}
                </label>
              }
            }
            @if (result()!.location.self_payment) {
              <p class="hqs-muted" data-testid="fee-hint">{{ t('selfcheckin.fee_hint') }}</p>
            }
            @if (!result()!.eligible && result()!.opens_at) {
              <p class="err" role="alert">{{ t('selfcheckin.opens_at', { time: time(result()!.opens_at) }) }}</p>
            }
            @if (error(); as e) {
              <p class="err" role="alert" data-testid="lookup-error">{{ e }}</p>
            }
            <button
              type="button"
              class="hqs-btn hqs-btn--primary"
              data-testid="checkin-submit"
              [disabled]="busy() || !canSubmit()"
              (click)="checkIn()"
            >
              {{
                busy()
                  ? t('selfcheckin.redirecting')
                  : t(result()!.location.self_payment ? 'selfcheckin.checkin_pay' : 'selfcheckin.checkin')
              }}
            </button>
          }
          <button type="button" class="hqs-btn hqs-btn--secondary" (click)="reset()">{{ t('selfcheckin.back') }}</button>
        </section>
      }
    </main>
  `,
  styles: `
    .wrap {
      max-width: 560px;
      margin: 0 auto;
      padding: 16px var(--hqs-gutter) 24px;
      display: grid;
      gap: 12px;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .brand {
      font-size: 14px;
      color: var(--hqs-muted);
    }
    h1 {
      font-size: 22px;
      font-weight: 700;
      margin: 0 0 4px;
    }
    .hqs-card {
      display: grid;
      gap: 10px;
    }
    .modes {
      display: flex;
      gap: 8px;
    }
    .modes label {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      border: 1px solid var(--hqs-border);
      border-radius: var(--hqs-radius);
      font-weight: 600;
    }
    .modes label.on {
      border-color: var(--hqs-navy);
    }
    .who {
      font-size: 18px;
      font-weight: 700;
    }
    .appts {
      margin: 0;
      padding-left: 18px;
    }
    .series {
      font-weight: 600;
    }
    .declare {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .err {
      color: var(--hqs-danger, #b42318);
      font-weight: 600;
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

  protected readonly mode = signal<Mode>('mrn');
  protected readonly value = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<LookupResponse | null>(null);
  protected readonly declared = signal<Set<string>>(new Set());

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
