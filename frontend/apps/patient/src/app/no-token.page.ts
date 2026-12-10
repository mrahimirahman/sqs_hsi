import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18nService } from '@hqs/i18n';

/** Landing page for any URL without a tracker token. */
@Component({
  selector: 'app-no-token-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap">
      <p class="brand">{{ t('common.hospital') }} · {{ t('tracker.title') }}</p>
      <section class="hqs-card">
        <h1>{{ t('tracker.no_token.title') }}</h1>
        <p class="hqs-muted">{{ t('tracker.no_token.body') }}</p>
      </section>
      <button type="button" class="hqs-btn hqs-btn--secondary" (click)="i18n.toggle()">
        {{ i18n.lang() === 'ms' ? 'English' : 'Bahasa Melayu' }}
      </button>
    </main>
  `,
  styles: `
    .wrap {
      max-width: 560px;
      margin: 0 auto;
      padding: 24px var(--hqs-gutter);
      display: grid;
      gap: 12px;
      justify-items: start;
    }
    .brand {
      font-size: 14px;
      color: var(--hqs-muted);
    }
    h1 {
      font-size: 22px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .hqs-card {
      width: 100%;
    }
  `,
})
export class NoTokenPage {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;
}
