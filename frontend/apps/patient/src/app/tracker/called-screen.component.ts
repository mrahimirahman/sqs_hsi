import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { I18nService, Lang } from '@hqs/i18n';
import { TicketComponent } from '@hqs/ui';

/**
 * Full-screen teal takeover (SQS HSI P4) shown when the patient is called: the number on a gently
 * pulsing ring, where to go, and "I'm on my way" as a white button on teal. The phone vibrates once when the screen appears
 * (silently ignored where the browser does not allow it).
 */
@Component({
  selector: 'app-called-screen',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'alert', 'aria-live': 'assertive' },
  template: `
    <div class="bar">
      <div class="bar__text">
        <div class="brand">{{ t('common.hospital') }}</div>
        <h1 class="title">{{ t('tracker.called.title') }}</h1>
      </div>
      <div class="hqs-lang lang" role="group" aria-label="Language">
        <button type="button" [attr.aria-pressed]="i18n.lang() === 'ms'" (click)="setLang('ms')">
          BM
        </button>
        <button type="button" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')">
          EN
        </button>
      </div>
    </div>
    <div class="centre">
      <div class="ring">
        <span class="ring__pulse" aria-hidden="true"></span>
        <span class="ring__line" aria-hidden="true"></span>
        <hqs-ticket [ticket]="ticket()" [size]="88" [onDark]="true" />
      </div>
      <p class="goto">
        {{ t('tracker.called.goto', { service_point: servicePoint(), station: station() }) }}
      </p>
    </div>
    <div class="actions">
      <button
        type="button"
        class="hqs-btn hqs-btn--on-teal hqs-btn--block hqs-btn--lg go"
        data-testid="called-proceed"
        (click)="proceed.emit()"
      >
        @if (companion()) {
          <span class="hqs-icon" aria-hidden="true">check</span>
          {{ t('companion.called.dismiss') }}
        } @else {
          <span class="hqs-icon" aria-hidden="true">directions_walk</span>
          {{ t('tracker.called.on_my_way') }}
        }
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
      gap: var(--hqs-space-lg);
      overflow-y: auto;
      padding: calc(var(--hqs-space-lg) + env(safe-area-inset-top, 0px)) var(--hqs-gutter)
        calc(var(--hqs-space-lg) + env(safe-area-inset-bottom, 0px));
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      animation: surface-enter 220ms var(--hqs-ease-enter);
    }
    .bar,
    .centre,
    .actions {
      width: 100%;
      max-width: 480px;
      margin: 0 auto;
    }
    .bar {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--hqs-space-sm);
    }
    .bar__text {
      display: grid;
      gap: var(--hqs-space-micro);
      min-width: 0;
    }
    .brand {
      font-size: 16px;
      color: rgba(255, 255, 255, 0.85);
    }
    .title {
      font-size: 22px;
      font-weight: 700;
      line-height: 30px;
      color: var(--hqs-on-dark);
    }
    /* BM | EN on teal: darker teal track, white active segment */
    .lang {
      flex: none;
      padding: var(--hqs-space-micro);
      background: var(--hqs-teal-dark);
      border: 1px solid rgba(255, 255, 255, 0.3);
    }
    .lang button {
      min-height: var(--hqs-touch);
      font-size: 16px;
      color: var(--hqs-on-dark);
    }
    .lang button[aria-pressed='true'] {
      background: var(--hqs-surface);
      color: var(--hqs-teal);
    }
    .lang button:focus-visible {
      outline: 3px solid var(--hqs-surface);
      outline-offset: 2px;
    }
    .centre {
      display: grid;
      justify-items: center;
      gap: var(--hqs-space-lg);
      padding: var(--hqs-space-xl) 0;
      text-align: center;
    }
    .ring {
      position: relative;
      display: grid;
      place-items: center;
      width: min(72vw, 288px);
      aspect-ratio: 1;
    }
    .ring > * {
      grid-area: 1 / 1;
    }
    .ring__pulse,
    .ring__line {
      border-radius: var(--hqs-radius-pill);
      pointer-events: none;
    }
    .ring__pulse {
      width: 100%;
      height: 100%;
      border: 4px solid rgba(255, 255, 255, 0.3);
      background: rgba(255, 255, 255, 0.1);
      animation: turn-pulse 2000ms ease-in-out infinite;
    }
    .ring__line {
      width: 83%;
      height: 83%;
      border: 1px solid rgba(255, 255, 255, 0.25);
    }
    .ring hqs-ticket {
      position: relative;
    }
    .goto {
      max-width: 320px;
      font-size: 24px;
      font-weight: 500;
      line-height: 34px;
      text-wrap: balance;
      color: var(--hqs-on-dark);
    }
    .go {
      color: var(--hqs-teal);
    }
    .go:focus-visible {
      outline-color: var(--hqs-surface);
    }
    @media (min-width: 900px) {
      :host {
        justify-content: center;
      }
      .centre {
        padding: var(--hqs-space-2xl) 0;
      }
    }
    @keyframes surface-enter {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @keyframes turn-pulse {
      0%,
      100% {
        transform: scale(0.96);
        opacity: 0.45;
      }
      50% {
        transform: scale(1.06);
        opacity: 0.18;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host,
      .ring__pulse {
        animation: none;
      }
    }
  `,
})
export class CalledScreenComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly ticket = input.required<string>();
  readonly servicePoint = input('');
  readonly station = input('');
  /** A companion only closes the screen; "Saya dalam perjalanan" is the patient's own answer (API-P06). */
  readonly companion = input(false);
  readonly proceed = output<void>();

  constructor() {
    try {
      navigator.vibrate?.([220, 120, 220]);
    } catch {
      // not supported or blocked: the visual alert is enough
    }
  }

  protected setLang(lang: Lang): void {
    this.i18n.setLang(lang);
  }
}
