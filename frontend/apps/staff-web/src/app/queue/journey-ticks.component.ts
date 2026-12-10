import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { JourneyStepView } from '@hqs/api';

/** One tick per journey step for a grid cell: ✓ done, ● current, ○ next (station name as tooltip). */
@Component({
  selector: 'app-journey-ticks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="ticks">
      @for (step of steps(); track step.seq) {
        <span
          class="ticks__step"
          [attr.data-state]="stateOf(step.status)"
          [title]="step.station.name + ' · ' + step.status"
          >{{ markerOf(step.status) }}</span
        >
      }
    </span>
  `,
})
export class JourneyTicksComponent {
  readonly steps = input<readonly JourneyStepView[] | null | undefined>([]);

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
