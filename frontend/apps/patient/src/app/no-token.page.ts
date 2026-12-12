import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18nService } from '@hqs/i18n';

/** Landing page for any URL without a tracker token (SQS HSI light shell, as P1). */
@Component({
  selector: 'app-no-token-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap">
      <div class="pt-brand">
        <span class="pt-logo" aria-hidden="true"><span class="hqs-icon">local_hospital</span></span>
        <p class="pt-brand__text">{{ t('common.hospital') }} · {{ t('tracker.title') }}</p>
      </div>
      <section class="hqs-card card">
        <span class="pt-tile tile" aria-hidden="true"><span class="hqs-icon">qr_code_scanner</span></span>
        <h1>{{ t('tracker.no_token.title') }}</h1>
        <p class="hqs-muted">{{ t('tracker.no_token.body') }}</p>
      </section>
      <button type="button" class="hqs-btn hqs-btn--secondary" (click)="i18n.toggle()">
        <span class="hqs-icon" aria-hidden="true">translate</span>
        {{ i18n.lang() === 'ms' ? 'English' : 'Bahasa Melayu' }}
      </button>
    </main>
  `,
  styles: `
    .wrap {
      max-width: 480px;
      margin: 0 auto;
      padding: calc(var(--hqs-space-lg) + env(safe-area-inset-top, 0px)) var(--hqs-gutter)
        var(--hqs-space-lg);
      display: grid;
      gap: var(--hqs-space-lg);
      justify-items: start;
    }
    .card {
      width: 100%;
      display: grid;
      gap: var(--hqs-space-xs);
      padding: var(--hqs-space-lg);
    }
    .tile {
      margin-bottom: var(--hqs-space-xs);
    }
    h1 {
      font-size: 28px;
      font-weight: 700;
      line-height: 36px;
      letter-spacing: -0.01em;
      text-wrap: balance;
    }
  `,
})
export class NoTokenPage {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;
}
