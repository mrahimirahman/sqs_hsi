import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { I18nService, Lang } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';

interface LanguageButton {
  code: Lang;
  label: string;
}

/** The pilot offers Bahasa Melayu and English only. */
const LANGUAGES: LanguageButton[] = [
  { code: 'ms', label: 'Bahasa Melayu' },
  { code: 'en', label: 'English' },
];

/** Step 1 of 2 (SQS HSI K1): welcome, language tiles, two large check-in choices, help footer. */
@Component({
  selector: 'app-welcome-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'kiosk-screen' },
  template: `
    <main class="kiosk-main main">
      <section class="intro">
        <h1 class="hero">{{ t('kiosk.welcome.title') }}</h1>
        <p class="kiosk-body kiosk-muted">{{ t('kiosk.lang.choose') }}</p>

        <div class="langs" role="group" aria-label="Language">
          @for (lang of languages; track lang.code) {
            <button
              type="button"
              class="lang kiosk-press"
              [class.lang--active]="i18n.lang() === lang.code"
              [attr.aria-pressed]="i18n.lang() === lang.code"
              (click)="choose(lang)"
            >
              {{ lang.label }}
            </button>
          }
        </div>
      </section>

      <section class="start">
        <div class="start__head">
          <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 1 }) }}</span>
          <h2 class="prompt">{{ t('kiosk.welcome.prompt') }}</h2>
        </div>

        <div class="choices">
          <button type="button" class="choice kiosk-press" (click)="start.emit('mykad')">
            <span class="choice__icon" aria-hidden="true"><span class="hqs-icon">badge</span></span>
            <span class="choice__title">{{ t('kiosk.choice.mykad') }}</span>
            <span class="choice__sub">{{ t('kiosk.choice.mykad.sub') }}</span>
          </button>
          <button type="button" class="choice kiosk-press" (click)="start.emit('qr')">
            <span class="choice__icon" aria-hidden="true"><span class="hqs-icon">qr_code_scanner</span></span>
            <span class="choice__title">{{ t('kiosk.choice.qr') }}</span>
            <span class="choice__sub">{{ t('kiosk.choice.qr.sub') }}</span>
          </button>
        </div>

        <div class="hqs-card no-appt">
          <span class="no-appt__icon hqs-icon" aria-hidden="true">event_busy</span>
          <span class="no-appt__text">
            <strong>{{ t('kiosk.no_appt') }}</strong>
            <span class="kiosk-muted">{{ t('kiosk.no_appt.body') }}</span>
          </span>
        </div>
      </section>
    </main>

    <footer class="kiosk-foot">
      <p class="kiosk-body kiosk-muted">{{ t('kiosk.help.prompt') }}</p>
      <button type="button" class="hqs-btn hqs-btn--lg help" (click)="help()">
        <span class="hqs-icon" aria-hidden="true">support_agent</span>
        {{ t('kiosk.help') }}
      </button>
    </footer>
  `,
  styles: `
    .main {
      justify-content: center;
      gap: var(--hqs-space-xl);
    }
    .intro {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: var(--hqs-space-xs);
    }
    .hero {
      font-size: 56px;
      line-height: 64px;
      font-weight: 700;
      letter-spacing: -1.5px;
      color: var(--hqs-text);
      text-wrap: balance;
    }
    .langs {
      width: 100%;
      margin-top: var(--hqs-space-md);
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--hqs-space-md);
    }
    .lang {
      min-height: var(--hqs-touch-kiosk);
      padding: var(--hqs-space-sm) var(--hqs-space-md);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-surface);
      color: var(--hqs-text);
      font-size: 24px;
      line-height: 30px;
      font-weight: 500;
      cursor: pointer;
    }
    .lang--active {
      background: var(--hqs-teal);
      border-color: var(--hqs-teal);
      color: var(--hqs-on-dark);
      font-weight: 600;
    }
    .start {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-md);
    }
    .start__head {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--hqs-space-xs);
    }
    .prompt {
      font-size: 28px;
      line-height: 36px;
      font-weight: 700;
      letter-spacing: -0.25px;
      color: var(--hqs-text);
    }
    .choices {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--hqs-space-lg);
    }
    .choice {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: var(--hqs-space-sm);
      min-height: 240px;
      padding: var(--hqs-space-xl) var(--hqs-space-lg);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-surface);
      color: var(--hqs-text);
      cursor: pointer;
    }
    .choice:active {
      border-color: var(--hqs-teal);
      background: var(--hqs-teal-soft);
    }
    .choice__icon {
      width: 64px;
      height: 64px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--hqs-radius);
      background: var(--hqs-series-a-bg);
      color: var(--hqs-teal);
      font-size: 30px;
    }
    .choice__title {
      font-size: 28px;
      line-height: 36px;
      font-weight: 700;
    }
    .choice__sub {
      font-size: 24px;
      line-height: 32px;
      color: var(--hqs-muted);
      text-wrap: balance;
    }
    .no-appt {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-md);
      padding: var(--hqs-space-md) var(--hqs-space-lg);
    }
    .no-appt__icon {
      flex: none;
      font-size: 32px;
      color: var(--hqs-muted);
    }
    .no-appt__text {
      display: flex;
      flex-direction: column;
    }
    .help {
      flex: none;
      background: var(--hqs-attention);
      color: var(--hqs-navy);
    }
    .help:focus-visible {
      outline-color: var(--hqs-navy);
    }
  `,
})
export class WelcomeScreen {
  protected readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly t = this.i18n.t;
  protected readonly languages = LANGUAGES;

  readonly start = output<'mykad' | 'qr'>();

  protected choose(button: LanguageButton): void {
    this.i18n.setLang(button.code);
  }

  protected help(): void {
    this.toast.show(this.t('kiosk.help.toast'), 5000);
  }
}
