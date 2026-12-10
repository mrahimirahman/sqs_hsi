import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * A large queue number with an optional caption. `size` is the font size in pixels
 * (56 by default; 88 on the "your turn" screen, 96 on the kiosk ticket).
 */
@Component({
  selector: 'hqs-ticket',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (caption()) {
      <div class="caption">{{ caption() }}</div>
    }
    <div
      class="number"
      [class.number--on-dark]="onDark()"
      [style.font-size.px]="size()"
      [style.line-height]="1"
    >
      {{ ticket() || '—' }}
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
    .number {
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--hqs-navy);
    }
    .number--on-dark {
      color: var(--hqs-on-dark);
    }
  `,
})
export class TicketComponent {
  readonly ticket = input<string | null | undefined>('');
  readonly caption = input<string | null | undefined>('');
  readonly size = input<number>(56);
  /** White digits for teal or navy backgrounds. */
  readonly onDark = input<boolean>(false);
}
