import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { I18nService } from '@hqs/i18n';

/** Deep-navy band at the top of every kiosk screen (SQS HSI K1–K5): hospital mark and name, clock and date. */
@Component({
  selector: 'app-kiosk-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="band">
      <div class="brand">
        <span class="logo" aria-hidden="true"><span class="hqs-icon">local_hospital</span></span>
        <span class="name">{{ t('common.hospital') }}</span>
      </div>
      <div class="clock">
        <span class="time">{{ time() }}</span>
        <span class="date">{{ date() }}</span>
      </div>
    </header>
  `,
  styles: `
    :host {
      display: block;
      flex: none;
    }
    .band {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--hqs-space-lg);
      padding: var(--hqs-space-md) var(--hqs-space-xl);
      background: var(--hqs-navy);
      color: var(--hqs-on-dark);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-md);
      min-width: 0;
    }
    .logo {
      flex: none;
      width: 48px;
      height: 48px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--hqs-radius);
      background: var(--hqs-navy-card);
      border: 1px solid var(--hqs-navy-line);
      font-size: 22px;
    }
    .name {
      font-size: 24px;
      line-height: 34px;
      font-weight: 600;
    }
    .clock {
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
    }
    .time {
      font-size: 28px;
      line-height: 34px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .date {
      font-size: 18px;
      line-height: 24px;
      color: var(--hqs-on-dark-muted);
    }
  `,
})
export class KioskHeaderComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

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
}
