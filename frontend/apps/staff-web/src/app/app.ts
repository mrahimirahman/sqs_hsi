import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { I18nService } from '@hqs/i18n';
import { PwaBarsComponent, ToastService } from '@hqs/ui';

/** Root: the routed page, the shared toast and the installable-app bars (update, offline, install). */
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
      <div class="hqs-toast" role="status">{{ message }}</div>
    }
  `,
})
export class App {
  protected readonly toast = inject(ToastService);
  protected readonly t = inject(I18nService).t;
}
