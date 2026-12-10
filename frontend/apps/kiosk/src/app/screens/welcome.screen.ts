import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  output,
  signal,
} from '@angular/core';
import { I18nService, Lang } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';

interface LanguageButton {
  code: string;
  label: string;
  lang?: Lang;
}

const LANGUAGES: LanguageButton[] = [
  { code: 'ms', label: 'Bahasa Melayu', lang: 'ms' },
  { code: 'en', label: 'English', lang: 'en' },
  { code: 'zh', label: '中文' },
  { code: 'ta', label: 'தமிழ்' },
];

/** Step 1 of 2: hospital name, clock, language, two large check-in choices, help. */
@Component({
  selector: 'app-welcome-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <div>
        <div class="hospital">{{ t('common.hospital') }}</div>
        <h1 class="title">{{ t('kiosk.welcome.title') }}</h1>
      </div>
      <div class="clock">
        <div class="time">{{ time() }}</div>
        <div class="date">{{ date() }}</div>
      </div>
    </header>

    <div class="langs" role="group" aria-label="Language">
      @for (lang of languages; track lang.code) {
        <button
          type="button"
          class="hqs-btn hqs-btn--secondary lang"
          [class.lang--active]="lang.lang && i18n.lang() === lang.lang"
          [attr.aria-pressed]="lang.lang ? i18n.lang() === lang.lang : null"
          (click)="choose(lang)"
        >
          {{ lang.label }}
        </button>
      }
    </div>

    <section class="main">
      <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 1 }) }}</span>
      <h2 class="prompt">{{ t('kiosk.welcome.prompt') }}</h2>

      <div class="choices">
        <button type="button" class="choice" (click)="start.emit('mykad')">
          <span class="icon" aria-hidden="true">▭</span>
          <span class="choice__title">{{ t('kiosk.choice.mykad') }}</span>
          <span class="choice__sub">{{ t('kiosk.choice.mykad.sub') }}</span>
        </button>
        <button type="button" class="choice" (click)="start.emit('qr')">
          <span class="icon" aria-hidden="true">▦</span>
          <span class="choice__title">{{ t('kiosk.choice.qr') }}</span>
          <span class="choice__sub">{{ t('kiosk.choice.qr.sub') }}</span>
        </button>
      </div>

      <div class="hqs-card no-appt">
        <strong>{{ t('kiosk.no_appt') }}</strong>
        <span class="hqs-muted">{{ t('kiosk.no_appt.body') }}</span>
      </div>
    </section>

    <footer class="bottom">
      <button type="button" class="hqs-btn hqs-btn--amber hqs-btn--lg help" (click)="help()">
        ? {{ t('kiosk.help') }}
      </button>
    </footer>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100%;
      gap: 20px;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .hospital {
      font-size: 18px;
      font-weight: 600;
      color: var(--hqs-teal-dark);
    }
    .title {
      font-size: 40px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--hqs-navy);
    }
    .clock {
      text-align: right;
    }
    .time {
      font-size: 36px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--hqs-navy);
    }
    .date {
      font-size: 15px;
      color: var(--hqs-muted);
    }
    .langs {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    .lang {
      min-height: 56px;
      font-size: 17px;
    }
    .lang--active {
      border-color: var(--hqs-teal);
      background: var(--hqs-teal-soft);
      color: var(--hqs-teal-dark);
    }
    .main {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .prompt {
      font-size: 26px;
      font-weight: 700;
      color: var(--hqs-navy);
    }
    .choices {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    .choice {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      min-height: 220px;
      padding: 24px;
      border: 2px solid transparent;
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      text-align: left;
      cursor: pointer;
      box-shadow: var(--hqs-shadow);
    }
    .choice:active {
      background: var(--hqs-teal-dark);
    }
    .choice:focus-visible {
      outline: 4px solid rgba(15, 118, 110, 0.35);
    }
    .icon {
      font-size: 44px;
      line-height: 1;
      margin-bottom: auto;
    }
    .choice__title {
      font-size: 28px;
      font-weight: 700;
    }
    .choice__sub {
      font-size: 16px;
      color: var(--hqs-on-dark-muted);
    }
    .no-appt {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 18px;
    }
    .bottom {
      display: flex;
      justify-content: flex-end;
    }
    .help {
      min-width: 200px;
    }
  `,
})
export class WelcomeScreen {
  protected readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly t = this.i18n.t;
  protected readonly languages = LANGUAGES;

  readonly start = output<'mykad' | 'qr'>();

  protected readonly now = signal(new Date());
  protected readonly time = () =>
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kuala_Lumpur',
    }).format(this.now());
  protected readonly date = () => this.i18n.formatDate(this.now());

  constructor() {
    const timer = setInterval(() => this.now.set(new Date()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected choose(button: LanguageButton): void {
    if (button.lang) this.i18n.setLang(button.lang);
    else this.toast.show(this.t('kiosk.lang.soon'));
  }

  protected help(): void {
    this.toast.show(this.t('kiosk.help.toast'), 5000);
  }
}
