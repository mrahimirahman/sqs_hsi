import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A large queue number with an optional caption. `size` is the font size in pixels
 * (56 by default; 88 on the "your turn" screen, 96 on the kiosk ticket). The number element is
 * re-created whenever the value changes, so the short rise animation plays on every new number
 * (and not at all under `prefers-reduced-motion`).
 */
@Component({
  selector: 'hqs-ticket',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (caption()) {
      <div class="caption">{{ caption() }}</div>
    }
    <div class="stage" [style.font-size.px]="size()" [style.line-height]="1">
      @for (value of shown(); track value) {
        <div class="number" [class.number--on-dark]="onDark()">{{ value }}</div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .caption {
      font-size: 14px;
      font-weight: 500;
      opacity: 0.8;
      margin-bottom: 4px;
    }
    .stage {
      display: grid;
    }
    .number {
      grid-area: 1 / 1;
      font-family: var(--hqs-font-number);
      font-weight: 800;
      letter-spacing: -0.02em;
      font-feature-settings:
        'tnum' 1,
        'lnum' 1;
      font-variant-numeric: tabular-nums lining-nums;
      color: var(--hqs-text);
      animation: hqs-rise 200ms cubic-bezier(0.2, 0, 0, 1);
    }
    .number--on-dark {
      color: var(--hqs-on-dark);
    }
    @keyframes hqs-rise {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .number {
        animation: none;
      }
    }
  `,
})
export class TicketComponent {
  readonly ticket = input<string | null | undefined>('');
  readonly caption = input<string | null | undefined>('');
  readonly size = input<number>(56);
  /** White digits for teal or navy backgrounds. */
  readonly onDark = input<boolean>(false);

  protected readonly shown = computed(() => [this.ticket() || '—']);
}
