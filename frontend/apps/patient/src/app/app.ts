import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { I18nService } from '@hqs/i18n';
import { PwaBarsComponent, ToastService } from '@hqs/ui';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, PwaBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <router-outlet />
    <hqs-pwa-bars
      [updateText]="t('pwa.update')"
      [reloadText]="t('pwa.reload')"
      [offlineText]="t('pwa.offline')"
      [installTitle]="t('pwa.install.title')"
      [installBody]="t('pwa.install.body')"
      [installYes]="t('pwa.install.yes')"
      [installLater]="t('pwa.install.later')"
    />
    @if (toast.message(); as message) {
      <div class="hqs-toast toast" role="status">
        <span class="hqs-icon toast__icon" aria-hidden="true">check_circle</span>
        <span class="toast__text">{{ message }}</span>
        <button type="button" class="toast__close" [attr.aria-label]="t('common.close')" (click)="toast.clear()">
          <span class="hqs-icon" aria-hidden="true">close</span>
        </button>
      </div>
    }
  `,
  styles: `
    /* I2.2: navy toast card with a teal tick and a close button, above the sticky action bar on phones */
    .toast {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-sm);
      width: calc(100% - 2 * var(--hqs-gutter));
      max-width: 480px;
      bottom: calc(88px + env(safe-area-inset-bottom, 0px));
      padding: var(--hqs-space-xs) var(--hqs-space-xs) var(--hqs-space-xs) var(--hqs-space-md);
      border: 1px solid var(--hqs-navy-line);
      border-radius: var(--hqs-radius-lg);
      font-size: 16px;
      line-height: 24px;
    }
    .toast__icon {
      flex: none;
      font-size: 24px;
      color: var(--hqs-teal-on-dark);
    }
    .toast__text {
      flex: 1;
      min-width: 0;
      padding: var(--hqs-space-xs) 0;
    }
    .toast__close {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--hqs-touch);
      height: var(--hqs-touch);
      border: 0;
      border-radius: var(--hqs-radius);
      background: transparent;
      color: var(--hqs-on-dark-muted);
      cursor: pointer;
    }
    .toast__close:hover {
      color: var(--hqs-on-dark);
    }
    .toast__close:focus-visible {
      outline: 3px solid var(--hqs-teal-on-dark);
      outline-offset: 2px;
    }
    @media (min-width: 768px) {
      .toast {
        bottom: var(--hqs-space-lg);
      }
    }
  `,
})
export class App {
  protected readonly toast = inject(ToastService);
  protected readonly t = inject(I18nService).t;
}
