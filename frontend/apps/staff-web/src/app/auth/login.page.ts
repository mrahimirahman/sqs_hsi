import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError, StaffApi, StaffRole } from '@hqs/api';
import { I18nService, Lang } from '@hqs/i18n';
import { environment } from '../../environments/environment';
import { StaffContext } from './staff-context.service';

const ROLE_OPTIONS: readonly StaffRole[] = ['CLINIC', 'PHARMACY', 'COUNTER', 'ADMIN'];

/**
 * `/login`: API-S20 dev login. Stores the JWT (`StaffSession`), the acting user/location and
 * stations (`StaffContext`), then shows `GET /staff/me`. CAS replaces this in the pilot.
 */
@Component({
  selector: 'app-login-page',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="hdr">
        <div class="brand">{{ t('common.hospital') }} · {{ t('staff.app.title') }}</div>
        <div class="hqs-lang" role="group" aria-label="Language">
          <button type="button" [attr.aria-pressed]="i18n.lang() === 'ms'" (click)="setLang('ms')">BM</button>
          <button type="button" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')">EN</button>
        </div>
      </header>

      <main class="hqs-card card">
        <div class="title-row">
          <h1>{{ t('staff.login.title') }}</h1>
          <span class="hqs-chip hqs-chip--amber">{{ t('staff.login.badge') }}</span>
        </div>
        <p class="hqs-note hqs-note--warning">
          Log masuk pembangunan / Dev login (CAS in pilot). {{ t('staff.login.note') }}
        </p>

        @if (context.isLoggedIn() && identity(); as me) {
          <section class="identity" data-testid="identity">
            <h2>{{ t('staff.login.signed_in', { user: me.user_id || context.actingUser() }) }}</h2>
            <dl>
              <dt>{{ t('staff.login.identity.roles') }}</dt>
              <dd>{{ (me.roles ?? []).join(', ') || '—' }}</dd>
              <dt>{{ t('staff.login.identity.stations') }}</dt>
              <dd>{{ (me.station_ids ?? []).join(', ') || t('staff.login.identity.any_station') }}</dd>
              <dt>{{ t('staff.login.identity.location') }}</dt>
              <dd>{{ me.acting_location || context.actingLocation() || '—' }}</dd>
              <dt>{{ t('staff.login.identity.facility') }}</dt>
              <dd>{{ me.facility || '—' }}</dd>
            </dl>
            <div class="actions">
              <a class="hqs-btn hqs-btn--primary" routerLink="/call">{{ t('staff.login.open_call') }}</a>
              <a class="hqs-btn hqs-btn--secondary" routerLink="/pharmacy">{{ t('staff.login.open_pharmacy') }}</a>
              <button type="button" class="hqs-btn hqs-btn--secondary" (click)="logout()">
                {{ t('staff.login.logout') }}
              </button>
            </div>
          </section>
        } @else {
          <form class="form" (ngSubmit)="submit()" novalidate>
            <label>
              <span>{{ t('staff.login.username') }} <b class="req">*</b></span>
              <input
                class="his-input"
                name="username"
                autocomplete="username"
                [ngModel]="username()"
                (ngModelChange)="username.set($event)"
                required
              />
            </label>

            <fieldset>
              <legend>{{ t('staff.login.roles') }}</legend>
              <div class="roles">
                @for (role of roleOptions; track role) {
                  <label class="check">
                    <input
                      type="checkbox"
                      [checked]="roles().includes(role)"
                      (change)="toggleRole(role)"
                    />
                    {{ role }}
                  </label>
                }
              </div>
            </fieldset>

            <label>
              <span>{{ t('staff.login.stations') }}</span>
              <input
                class="his-input"
                name="stations"
                [ngModel]="stations()"
                (ngModelChange)="stations.set($event)"
                placeholder="CLN-ORT, PHM-OP"
              />
            </label>

            <label>
              <span>{{ t('staff.login.location') }}</span>
              <input
                class="his-input"
                name="location"
                list="login-locations"
                [ngModel]="location()"
                (ngModelChange)="location.set($event)"
                placeholder="ORT-R3"
              />
              <datalist id="login-locations">
                @for (sp of locationSuggestions(); track sp) {
                  <option [value]="sp"></option>
                }
              </datalist>
            </label>

            @if (error(); as message) {
              <p class="hqs-note hqs-note--danger" role="alert">{{ message }}</p>
            }

            <button type="submit" class="hqs-btn hqs-btn--primary hqs-btn--block" [disabled]="busy()">
              {{ busy() ? t('staff.login.busy') : t('staff.login.submit') }}
            </button>
          </form>
        }
      </main>
    </div>
  `,
  styles: `
    .page {
      min-height: 100vh;
      display: grid;
      grid-template-rows: auto 1fr;
      gap: 24px;
    }
    .hdr {
      background: var(--hqs-navy);
      color: var(--hqs-on-dark);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 24px;
    }
    .brand {
      font-weight: 600;
      font-size: 15px;
    }
    .card {
      width: min(560px, calc(100% - 32px));
      margin: 0 auto;
      align-self: start;
      display: grid;
      gap: 16px;
      padding: 24px;
    }
    .title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    h1 {
      font-size: 22px;
      font-weight: 700;
      color: var(--hqs-navy);
    }
    .form {
      display: grid;
      gap: 14px;
    }
    .form label:not(.check) {
      display: grid;
      gap: 6px;
      font-size: 13px;
      font-weight: 600;
      color: var(--hqs-muted);
    }
    .req {
      color: #b91c1c;
    }
    fieldset {
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      padding: 10px 14px 12px;
      margin: 0;
    }
    legend {
      font-size: 13px;
      font-weight: 600;
      color: var(--hqs-muted);
      padding: 0 6px;
    }
    .roles {
      display: flex;
      gap: 16px;
      flex-wrap: wrap;
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      min-height: var(--hqs-touch);
      cursor: pointer;
    }
    .check input {
      width: 18px;
      height: 18px;
    }
    .identity {
      display: grid;
      gap: 12px;
    }
    .identity h2 {
      font-size: 18px;
      font-weight: 700;
    }
    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 6px 16px;
      margin: 0;
      font-size: 14px;
    }
    dt {
      color: var(--hqs-muted);
    }
    dd {
      margin: 0;
      font-weight: 600;
    }
    .actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }
  `,
})
export class LoginPage {
  private readonly api = inject(StaffApi);
  private readonly router = inject(Router);
  protected readonly context = inject(StaffContext);
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  /** `?next=/call/...` from the guard. */
  readonly next = input<string | undefined>();

  protected readonly roleOptions = ROLE_OPTIONS;
  protected readonly username = signal(environment.login.username);
  protected readonly roles = signal<StaffRole[]>([...(environment.login.roles as StaffRole[])]);
  protected readonly stations = signal(environment.login.stationIds);
  protected readonly location = signal(environment.login.location);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly identity = this.context.identity;

  protected readonly locationSuggestions = computed(() => {
    const ids = parseList(this.stations());
    const out: string[] = [];
    for (const id of ids) out.push(...(environment.servicePoints[id] ?? []));
    return out;
  });

  constructor() {
    // A page reload with a live token: show who is logged in again.
    if (this.context.isLoggedIn() && !this.context.identity()) {
      void this.loadIdentity();
    }
  }

  protected setLang(lang: Lang): void {
    this.i18n.setLang(lang);
  }

  protected toggleRole(role: StaffRole): void {
    const current = this.roles();
    this.roles.set(
      current.includes(role) ? current.filter((r) => r !== role) : [...current, role],
    );
  }

  protected async submit(): Promise<void> {
    const username = this.username().trim();
    if (!username) {
      this.error.set(this.t('staff.login.required'));
      return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const stationIds = parseList(this.stations());
    const location = this.location().trim();
    try {
      await this.api.devLogin({
        username,
        roles: this.roles().length ? this.roles() : undefined,
        station_ids: stationIds,
      });
      this.context.set({
        actingUser: username,
        actingLocation: location,
        stationIds,
        roles: this.roles(),
      });
      await this.loadIdentity();
      const next = this.next();
      if (next && next !== '/login') void this.router.navigateByUrl(next);
    } catch (err) {
      const apiError = ApiError.from(err);
      this.error.set(
        this.t('staff.login.failed', {
          detail: apiError.problem.detail || apiError.problem.title || apiError.code,
        }),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected logout(): void {
    this.context.logout();
  }

  private async loadIdentity(): Promise<void> {
    try {
      this.context.identity.set(await this.api.me());
    } catch (err) {
      const apiError = ApiError.from(err);
      if (apiError.status === 401) return; // the interceptor has already cleared the session
      this.context.identity.set({
        user_id: this.context.actingUser(),
        roles: this.context.roles(),
        station_ids: this.context.stationIds(),
        acting_location: this.context.actingLocation(),
      });
    }
  }
}

function parseList(value: string): string[] {
  return value
    .split(/[,\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}
