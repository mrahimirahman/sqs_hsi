import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { I18nService, Lang } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';

/**
 * HIS-style frame (docs/spec/06 §6): left icon rail, top bar with hospital + department, date,
 * user and language, and the page content. The Vaadin build mounts the same content inside the
 * real HIS shell.
 */
@Component({
  selector: 'app-his-shell',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="his-shell">
      <nav class="his-rail" [attr.aria-label]="t('staff.app.title')">
        <a class="his-rail__item" routerLink="/call" routerLinkActive="is-active" [title]="t('staff.nav.call')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
          </svg>
          <span>{{ t('staff.nav.call') }}</span>
        </a>
        <a class="his-rail__item" routerLink="/arrive" routerLinkActive="is-active" [title]="t('staff.nav.arrive')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 21v-3M21 14h-3" />
          </svg>
          <span>{{ t('staff.nav.arrive') }}</span>
        </a>
        @if (context.hasPharmacy()) {
          <a class="his-rail__item" routerLink="/pharmacy" routerLinkActive="is-active" [title]="t('staff.nav.pharmacy')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
              <path d="m8.5 8.5 7 7" />
            </svg>
            <span>{{ t('staff.nav.pharmacy') }}</span>
          </a>
        }
        @if (context.canReadConfig()) {
          <a class="his-rail__item" routerLink="/settings" routerLinkActive="is-active" [title]="t('staff.nav.settings')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
            </svg>
            <span>{{ t('staff.nav.settings') }}</span>
          </a>
        }
        <span class="his-rail__spacer"></span>
        <button type="button" class="his-rail__item" (click)="logout()" [title]="t('staff.nav.logout')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <path d="m16 17 5-5-5-5" />
            <path d="M21 12H9" />
          </svg>
          <span>{{ t('staff.nav.logout') }}</span>
        </button>
      </nav>

      <div class="his-main">
        <header class="his-topbar">
          <div class="his-topbar__brand">
            <span class="his-topbar__hospital">{{ t('common.hospital') }}</span>
            @if (department()) {
              <span class="his-topbar__dept">· {{ department() }}</span>
            }
          </div>
          <div class="his-topbar__meta">
            <span>{{ today() }}</span>
            <span class="his-topbar__user">{{ context.displayName() }}</span>
            <div class="hqs-lang hqs-lang--light" role="group" aria-label="Language">
              <button type="button" [attr.aria-pressed]="i18n.lang() === 'ms'" (click)="setLang('ms')">BM</button>
              <button type="button" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')">EN</button>
            </div>
          </div>
        </header>
        <main class="his-content">
          <ng-content />
        </main>
      </div>
    </div>
  `,
})
export class HisShellComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly context = inject(StaffContext);
  private readonly router = inject(Router);
  protected readonly t = this.i18n.t;

  /** Department or station shown after the hospital name. */
  readonly department = input<string>('');

  protected readonly today = computed(() => this.i18n.formatDate(new Date()));

  protected setLang(lang: Lang): void {
    this.i18n.setLang(lang);
  }

  protected logout(): void {
    this.context.logout();
    void this.router.navigate(['/login']);
  }
}
