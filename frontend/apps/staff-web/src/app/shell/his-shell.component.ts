import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { I18nService, Lang } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';

const TIME_ZONE = 'Asia/Kuala_Lumpur';

/** Routes that keep the SQS design (QMS-owned admin pages, ADR-0020); everything else wears the HIS chrome. */
const SQS_ROUTES = ['settings', 'reports/satisfaction', 'reports/wait-profile'];

/**
 * Staff console frame, two looks decided by route:
 * - HIS chrome (`/call`, `/arrive`, `/pharmacy`, `/lab`): the operation views are stand-ins for screens that will live
 *   inside HIS@KKM (Vaadin 7), so they wear its look: slate top bar with hospital, department, date (with
 *   Hijri), user, BM | EN and "Log keluar"; then the page title row with the square module tiles on the right.
 *   Styles are scoped under `.his-chrome` in styles.scss.
 * - SQS chrome (`/settings`, ADR-0020): deep-navy left icon rail with the views, user and "Log keluar"; slim
 *   top bar; below 900px the rail turns into a bottom tab bar (R2).
 * Pages put their title row in the `[hcTitle]` slot and everything else in the default slot.
 */
@Component({
  selector: 'app-his-shell',
  imports: [RouterLink, RouterLinkActive, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #titleSlot><ng-content select="[hcTitle]" /></ng-template>
    <ng-template #bodySlot><ng-content /></ng-template>
    <ng-template #navLinks let-tile>
      <a [class]="tile ? 'hc-tile' : 'his-rail__item'" routerLink="/call" routerLinkActive="is-active" ariaCurrentWhenActive="page" [title]="t('staff.nav.call')">
        <span class="hqs-icon" aria-hidden="true">campaign</span>
        <span>{{ t('staff.nav.call') }}</span>
      </a>
      <a [class]="tile ? 'hc-tile' : 'his-rail__item'" routerLink="/arrive" routerLinkActive="is-active" ariaCurrentWhenActive="page" [title]="t('staff.nav.arrive')">
        <span class="hqs-icon" aria-hidden="true">qr_code_scanner</span>
        <span>{{ t('staff.nav.arrive') }}</span>
      </a>
      @if (context.hasPharmacy()) {
        <a [class]="tile ? 'hc-tile' : 'his-rail__item'" routerLink="/pharmacy" routerLinkActive="is-active" ariaCurrentWhenActive="page" [title]="t('staff.nav.pharmacy')">
          <span class="hqs-icon" aria-hidden="true">medication</span>
          <span>{{ t('staff.nav.pharmacy') }}</span>
        </a>
      }
      @if (context.hasLab()) {
        <a [class]="tile ? 'hc-tile' : 'his-rail__item'" routerLink="/lab" routerLinkActive="is-active" ariaCurrentWhenActive="page" [title]="t('staff.nav.lab')" data-testid="nav-lab">
          <span class="hqs-icon" aria-hidden="true">bloodtype</span>
          <span>{{ t('staff.nav.lab') }}</span>
        </a>
      }
      @if (context.canReadConfig()) {
        <a [class]="tile ? 'hc-tile' : 'his-rail__item'" routerLink="/settings" routerLinkActive="is-active" ariaCurrentWhenActive="page" [title]="t('staff.nav.settings')">
          <span class="hqs-icon" aria-hidden="true">settings</span>
          <span>{{ t('staff.nav.settings') }}</span>
        </a>
        <a [class]="tile ? 'hc-tile' : 'his-rail__item'" routerLink="/reports/satisfaction" routerLinkActive="is-active" ariaCurrentWhenActive="page" [title]="t('staff.nav.reports')" data-testid="nav-reports">
          <span class="hqs-icon" aria-hidden="true">sentiment_satisfied</span>
          <span>{{ t('staff.nav.reports') }}</span>
        </a>
        <a [class]="tile ? 'hc-tile' : 'his-rail__item'" routerLink="/reports/wait-profile" routerLinkActive="is-active" ariaCurrentWhenActive="page" [title]="t('staff.nav.wait_profile')" data-testid="nav-wait-profile">
          <span class="hqs-icon" aria-hidden="true">schedule</span>
          <span>{{ t('staff.nav.wait_profile') }}</span>
        </a>
      }
    </ng-template>

    @if (hisChrome) {
      <div class="his-chrome" data-chrome="his">
        <header class="hc-top">
          <div class="hc-brand">
            <span class="hc-crest" aria-hidden="true"></span>
            <span class="hc-word">HIS&#64;KKM</span>
            <div class="hc-stack">
              <span class="hc-hospital">{{ t('common.hospital') }}</span>
              @if (department()) {
                <span class="hc-sub">{{ department() }}</span>
              }
            </div>
          </div>
          <div class="hc-stack hc-date">
            <span class="hc-day">{{ today() }}</span>
            @if (hijri()) {
              <span class="hc-sub">{{ hijri() }}</span>
            }
          </div>
          <div class="hc-user">
            <span class="hc-avatar" aria-hidden="true"><span class="hqs-icon">person</span></span>
            <span class="hc-user__name">{{ context.displayName() }}</span>
          </div>
          <div class="hc-tools">
            <div class="hc-lang" role="group" aria-label="Language">
              <span class="hqs-icon" aria-hidden="true">translate</span>
              <button type="button" [attr.aria-pressed]="i18n.lang() === 'ms'" (click)="setLang('ms')">BM</button>
              <span aria-hidden="true">|</span>
              <button type="button" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')">EN</button>
            </div>
            <button type="button" class="hc-tool" (click)="logout()" [title]="t('staff.nav.logout')">
              <span class="hqs-icon" aria-hidden="true">power_settings_new</span>
              <span>{{ t('staff.nav.logout') }}</span>
            </button>
          </div>
        </header>
        <div class="hc-head">
          <div class="hc-head__title"><ng-container [ngTemplateOutlet]="titleSlot" /></div>
          <nav class="hc-tiles" [attr.aria-label]="t('staff.app.title')">
            <ng-container [ngTemplateOutlet]="navLinks" [ngTemplateOutletContext]="{ $implicit: true }" />
          </nav>
        </div>
        <main class="hc-content">
          <ng-container [ngTemplateOutlet]="bodySlot" />
        </main>
      </div>
    } @else {
      <div class="his-shell" data-chrome="sqs">
        <aside class="his-rail">
          <div class="his-rail__logo" aria-hidden="true">
            <span class="hqs-icon">local_hospital</span>
          </div>
          <nav class="his-rail__nav" [attr.aria-label]="t('staff.app.title')">
            <ng-container [ngTemplateOutlet]="navLinks" [ngTemplateOutletContext]="{ $implicit: false }" />
          </nav>
          <div class="his-rail__foot">
            @if (context.displayName(); as user) {
              <div class="his-rail__user">
                <span class="his-rail__name" [title]="user">{{ user }}</span>
                @if (context.roles().length) {
                  <span class="his-rail__role">{{ context.roles().join(' · ') }}</span>
                }
              </div>
            }
            <button type="button" class="his-rail__item" (click)="logout()" [title]="t('staff.nav.logout')">
              <span class="hqs-icon" aria-hidden="true">logout</span>
              <span>{{ t('staff.nav.logout') }}</span>
            </button>
          </div>
        </aside>

        <div class="his-main">
          <header class="his-topbar">
            <div class="his-topbar__brand">
              <span class="his-topbar__hospital">{{ t('common.hospital') }}</span>
              @if (department()) {
                <span class="his-topbar__dept">· {{ department() }}</span>
              }
            </div>
            <div class="his-topbar__meta">
              <span class="his-topbar__date">{{ i18n.formatDate(now) }}</span>
              <span class="his-topbar__user">{{ context.displayName() }}</span>
              <div class="hqs-lang hqs-lang--light" role="group" aria-label="Language">
                <button type="button" [attr.aria-pressed]="i18n.lang() === 'ms'" (click)="setLang('ms')">BM</button>
                <button type="button" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')">EN</button>
              </div>
            </div>
          </header>
          <main class="his-content">
            <ng-container [ngTemplateOutlet]="titleSlot" />
            <ng-container [ngTemplateOutlet]="bodySlot" />
          </main>
        </div>
      </div>
    }
  `,
})
export class HisShellComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly context = inject(StaffContext);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });
  protected readonly t = this.i18n.t;

  /** Department or station shown after (SQS) or under (HIS) the hospital name. */
  readonly department = input<string>('');

  protected readonly now = new Date();

  /** HIS chrome for the operation routes; the SQS design for the QMS admin pages. Fixed for the page's life. */
  protected readonly hisChrome = !this.isSqsRoute();

  /** "Jumaat 11 Disember 2026" (no comma after the weekday, as HIS@KKM prints it). */
  protected readonly today = computed(() =>
    new Intl.DateTimeFormat(this.i18n.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: TIME_ZONE,
    })
      .formatToParts(this.now)
      .filter((p) => p.type !== 'literal')
      .map((p) => p.value)
      .join(' '),
  );

  /** "21 Jamadilakhir 1448H" from the Umm al-Qura calendar; empty when the runtime lacks it. */
  protected readonly hijri = computed(() => {
    const months = this.t('staff.shell.hijri.months').split(',');
    try {
      const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        day: 'numeric',
        month: 'numeric',
        year: 'numeric',
        timeZone: TIME_ZONE,
      });
      if (f.resolvedOptions().calendar !== 'islamic-umalqura') return '';
      const parts = Object.fromEntries(f.formatToParts(this.now).map((p) => [p.type, p.value]));
      const month = months[Number(parts['month']) - 1];
      if (!month || !parts['day'] || !parts['year']) return '';
      return this.t('staff.shell.hijri', { d: parts['day'], m: month.trim(), y: parts['year'] });
    } catch {
      return '';
    }
  });

  protected setLang(lang: Lang): void {
    this.i18n.setLang(lang);
  }

  protected logout(): void {
    this.context.logout();
    void this.router.navigate(['/login']);
  }

  private isSqsRoute(): boolean {
    const path = this.route?.snapshot.routeConfig?.path ?? '';
    const url = this.router.url.split(/[?#]/)[0];
    return SQS_ROUTES.some((r) => path === r || url === `/${r}` || url.startsWith(`/${r}/`));
  }
}
