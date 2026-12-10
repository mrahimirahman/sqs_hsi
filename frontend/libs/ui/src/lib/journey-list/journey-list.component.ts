import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Structural subset of the API's `JourneyStepView`; the API type is assignable to it. */
export interface JourneyListStep {
  seq: number;
  station: { id: string; name: string; type?: string | null };
  status: string;
  /** Already-translated hint shown under the station name (e.g. "Pergi sekarang"). */
  hint?: string | null;
  /** Optional right-aligned detail such as an appointment time or "12 min". */
  detail?: string | null;
}

/**
 * Ordered journey: ✓ done, ● current, ○ next. Steps with status DONE are ticked,
 * ACTIVE/READY are current, everything else is upcoming (SKIPPED/CANCELLED are struck through).
 */
@Component({
  selector: 'hqs-journey-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="list" [class.list--compact]="compact()">
      @for (step of steps(); track step.seq) {
        <li class="step" [attr.data-state]="stateOf(step.status)">
          <span class="marker" aria-hidden="true">{{ markerOf(step.status) }}</span>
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
    :host {
      display: block;
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    .step {
      display: grid;
      grid-template-columns: 28px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      min-height: 44px;
    }
    .list--compact .step {
      min-height: 36px;
      gap: 8px;
    }
    .marker {
      width: 28px;
      height: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 999px;
      font-size: 15px;
      font-weight: 700;
      color: var(--hqs-muted);
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
    }
    .body {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .name {
      font-weight: 600;
      font-size: 16px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .hint {
      font-size: 13px;
      color: var(--hqs-muted);
    }
    .detail {
      font-size: 13px;
      color: var(--hqs-muted);
      font-variant-numeric: tabular-nums;
    }
    .step[data-state='done'] .marker {
      background: var(--hqs-success-bg);
      color: var(--hqs-success-text);
      border-color: transparent;
    }
    .step[data-state='done'] .name {
      color: var(--hqs-muted);
      font-weight: 500;
    }
    .step[data-state='current'] .marker {
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      border-color: transparent;
    }
    .step[data-state='current'] .name {
      color: var(--hqs-teal-dark);
    }
    .step[data-state='current'] .hint {
      color: var(--hqs-teal-dark);
      font-weight: 600;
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

  protected markerOf(status: string): string {
    const state = this.stateOf(status);
    if (state === 'done') return '✓';
    if (state === 'current') return '●';
    return '○';
  }
}
