import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { I18nService } from '@hqs/i18n';
import { TicketComponent } from '@hqs/ui';

/**
 * Full-screen teal takeover shown when the patient is called: the number on a gently pulsing
 * ring, where to go, and "I'm on my way". The phone vibrates once when the screen appears
 * (silently ignored where the browser does not allow it).
 */
@Component({
  selector: 'app-called-screen',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'alert', 'aria-live': 'assertive' },
  template: `
    <div class="top">
      <div class="brand">{{ t('common.hospital') }}</div>
      <h1 class="title">{{ t('tracker.called.title') }}</h1>
      <div class="ring">
        <hqs-ticket [ticket]="ticket()" [size]="88" [onDark]="true" />
      </div>
    </div>
    <div class="hqs-card where">
      <p class="goto">
        {{ t('tracker.called.goto', { service_point: servicePoint(), station: station() }) }}
      </p>
      <button
        type="button"
        class="hqs-btn hqs-btn--primary hqs-btn--block hqs-btn--lg"
        (click)="proceed.emit()"
      >
        {{ t('tracker.called.on_my_way') }}
      </button>
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 24px var(--hqs-gutter) calc(24px + env(safe-area-inset-bottom));
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      animation: fade-in 200ms ease-out;
    }
    .top {
      display: grid;
      gap: 12px;
      padding-top: 6vh;
      text-align: center;
      justify-items: center;
    }
    .brand {
      font-size: 14px;
      color: var(--hqs-on-dark-muted);
    }
    .title {
      font-size: 30px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .ring {
      position: relative;
      margin-top: 12px;
      padding: 28px 36px;
      border-radius: 999px;
    }
    .ring::before,
    .ring::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      border: 2px solid rgba(255, 255, 255, 0.45);
      animation: pulse 2.2s ease-out infinite;
    }
    .ring::after {
      animation-delay: 1.1s;
    }
    .where {
      display: grid;
      gap: 16px;
      color: var(--hqs-text);
      max-width: 480px;
      width: 100%;
      margin: 0 auto;
    }
    .goto {
      font-size: 20px;
      font-weight: 700;
      text-align: center;
      color: var(--hqs-navy);
    }
    @media (min-width: 900px) {
      :host {
        flex-direction: row;
        align-items: center;
        justify-content: center;
        gap: 48px;
      }
      .top {
        padding-top: 0;
      }
    }
    @keyframes fade-in {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @keyframes pulse {
      from {
        transform: scale(1);
        opacity: 0.9;
      }
      to {
        transform: scale(1.45);
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host,
      .ring::before,
      .ring::after {
        animation: none;
      }
    }
  `,
})
export class CalledScreenComponent {
  protected readonly t = inject(I18nService).t;

  readonly ticket = input.required<string>();
  readonly servicePoint = input('');
  readonly station = input('');
  readonly proceed = output<void>();

  constructor() {
    try {
      navigator.vibrate?.([220, 120, 220]);
    } catch {
      // not supported or blocked: the visual alert is enough
    }
  }
}
