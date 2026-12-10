import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastService } from '@hqs/ui';

/** Root: the routed page plus the shared toast. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <router-outlet />
    @if (toast.message(); as message) {
      <div class="hqs-toast" role="status">{{ message }}</div>
    }
  `,
})
export class App {
  protected readonly toast = inject(ToastService);
}
