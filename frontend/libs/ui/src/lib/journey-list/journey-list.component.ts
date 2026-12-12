import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Structural subset of the API's `JourneyStepView`; the API type is assignable to it. */
export interface JourneyListStep {
  seq: number;
  station: { id: string; name: string; type?: string | null };
  status: string;
  /** Already-translated hint shown after the station name (e.g. "Pergi sekarang"). */
  hint?: string | null;
  /** Optional right-aligned detail such as an appointment time or "12 min". */
  detail?: string | null;
}

/**
 * Ordered journey (SQS HSI P3): green check_circle done, teal radio_button_checked current, muted
 * radio_button_unchecked next. Steps with status DONE are ticked, ACTIVE/READY are current,
 * everything else is upcoming (SKIPPED/CANCELLED are struck through).
 */
@Component({
  selector: 'hqs-journey-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="list" [class.list--compact]="compact()">
      @for (step of steps(); track step.seq) {
        <li class="step" [attr.data-state]="stateOf(step.status)">
          <span class="marker hqs-icon" aria-hidden="true">{{ iconOf(step.status) }}</span>
          <span class="body">
            <span class="name">{{ step.station.name }}</span>
            @if (step.hint) {
              <span class="hint">{{ step.hint }}</span>
            }
          </span>
          @if (step.detail) {
            <span class="detail">{{ step.detail }}</span>
          }
        </li>
      }
    </ol>
  `,
  styles: `
    /* Font scales with --hqs-journey-font (16px on phones; kiosks may raise it). */
    :host {
      display: block;
      font-size: var(--hqs-journey-font, 16px);
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--hqs-space-md);
    }
    .list--compact {
      gap: var(--hqs-space-xs);
    }
    .step {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: start;
      gap: var(--hqs-space-sm);
    }
    .list--compact .step {
      gap: var(--hqs-space-xs);
    }
    .marker {
      font-size: 1.5em;
      color: var(--hqs-muted);
    }
    .body {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      column-gap: 0.4em;
      min-width: 0;
      padding-top: 0.125em;
      line-height: 1.5;
    }
    .name {
      font-size: 1em;
      font-weight: 400;
      color: var(--hqs-text);
      overflow-wrap: anywhere;
    }
    /* "Klinik Perubatan · Pergi sekarang": the separator is decoration only */
    .hint {
      font-size: 1em;
      color: var(--hqs-muted);
    }
    .hint::before {
      content: '·';
      margin-right: 0.4em;
    }
    .detail {
      padding-top: 0.125em;
      font-size: 1em;
      line-height: 1.5;
      color: var(--hqs-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .step[data-state='done'] .marker {
      color: var(--hqs-success);
    }
    .step[data-state='current'] .marker,
    .step[data-state='current'] .name,
    .step[data-state='current'] .hint {
      color: var(--hqs-teal);
      font-weight: 600;
    }
    .step[data-state='next'] .name {
      color: var(--hqs-muted);
    }
    .step[data-state='dropped'] .name {
      text-decoration: line-through;
      color: var(--hqs-muted);
    }
  `,
})
export class JourneyListComponent {
  readonly steps = input.required<readonly JourneyListStep[]>();
  readonly compact = input<boolean>(false);

  protected stateOf(status: string): 'done' | 'current' | 'next' | 'dropped' {
    switch (status) {
      case 'DONE':
        return 'done';
      case 'ACTIVE':
      case 'READY':
        return 'current';
      case 'SKIPPED':
      case 'CANCELLED':
        return 'dropped';
      default:
        return 'next';
    }
  }

  /** Material Symbols ligature of the step marker; the station name is its text label. */
  protected iconOf(status: string): string {
    switch (this.stateOf(status)) {
      case 'done':
        return 'check_circle';
      case 'current':
        return 'radio_button_checked';
      case 'dropped':
        return 'block';
      default:
        return 'radio_button_unchecked';
    }
  }
}
