import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { I18nService } from '@hqs/i18n';
import { TicketComponent } from '@hqs/ui';

/** Full-screen teal takeover shown when the patient is called. */
@Component({
  selector: 'app-called-screen',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'alert', 'aria-live': 'assertive' },
  template: `
    <div class="top">
      <div class="brand">{{ t('common.hospital') }}</div>
      <h1 class="title">{{ t('tracker.called.title') }}</h1>
      <hqs-ticket [ticket]="ticket()" [size]="88" [onDark]="true" />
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
      padding-top: 8vh;
      text-align: center;
    }
    .top hqs-ticket {
      margin-top: 8px;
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
    @keyframes fade-in {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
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
}
