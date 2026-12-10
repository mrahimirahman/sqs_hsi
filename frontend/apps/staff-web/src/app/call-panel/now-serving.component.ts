import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { QueueEntryView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { TicketComponent } from '@hqs/ui';
import { environment } from '../../environments/environment';
import { patientName } from '../queue/labels';

/**
 * "Sedang dipanggil / Now serving" card of the call panel: the entry at this room/counter, its
 * status and call count, and the queue commands (API-S03..S08).
 */
@Component({
  selector: 'app-now-serving',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card card">
      <header class="head">
        <h2>{{ t('staff.call.now_serving') }}</h2>
        <span class="sp">{{ servicePointLabel() }}</span>
      </header>

      @if (entry(); as e) {
        <div class="current" data-testid="current">
          <hqs-ticket [ticket]="e.ticket" [size]="72" />
          <div class="meta">
            <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">
              {{ t('staff.status.' + e.status) }}
            </span>
            <span class="count">
              {{ t('staff.call.call_count', { n: e.call_count ?? 1, max: maxCalls }) }}
            </span>
            @if (e.called_at) {
              <span class="hqs-muted">{{ t('staff.call.called_at', { time: i18n.formatTime(e.called_at) }) }}</span>
            }
          </div>
          @if (name(); as name) {
            <div class="patient">
              <span class="patient__name">{{ name }}</span>
              @if (e.patient?.mrn) {
                <span class="hqs-muted">{{ t('staff.grid.mrn', { mrn: e.patient.mrn }) }}</span>
              }
            </div>
          }
        </div>
      } @else {
        <div class="empty">
          <hqs-ticket ticket="" [size]="72" />
          <p class="hqs-muted">{{ t('staff.call.nobody', { sp: servicePointLabel() }) }}</p>
          <p class="hqs-muted small">{{ t('staff.call.nobody.hint') }}</p>
        </div>
      }

      <div class="commands">
        <button
          type="button"
          class="hqs-btn hqs-btn--primary hqs-btn--block hqs-btn--lg"
          data-action="call-next"
          [disabled]="!canCallNext()"
          (click)="callNext.emit()"
        >
          {{ t('staff.call.next') }}
        </button>
        <div class="row">
          <button type="button" class="hqs-btn hqs-btn--secondary" data-action="recall" [disabled]="!can('recall')" (click)="recall.emit()">
            {{ t('staff.call.recall') }}
          </button>
          <button type="button" class="hqs-btn hqs-btn--amber" data-action="skip" [disabled]="!can('skip')" (click)="skip.emit()">
            {{ t('staff.call.skip') }}
          </button>
          <button type="button" class="hqs-btn hqs-btn--secondary danger" data-action="no-show" [disabled]="!can('noShow')" (click)="noShow.emit()">
            {{ t('staff.call.no_show') }}
          </button>
        </div>
        <div class="row">
          <button type="button" class="hqs-btn hqs-btn--secondary" data-action="serve-start" [disabled]="!can('serveStart')" (click)="serveStart.emit()">
            {{ t('staff.call.serve_start') }}
          </button>
          <button type="button" class="hqs-btn hqs-btn--primary" data-action="done" [disabled]="!can('done')" (click)="done.emit()">
            {{ t('staff.call.done') }}
          </button>
        </div>
        @if (canRemoveCategory()) {
          <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--block" data-action="remove-category" [disabled]="busy()"
                  [title]="t('staff.call.remove_category.hint')" (click)="removeCategory.emit()">
            {{ t('staff.call.remove_category') }}
          </button>
        }
      </div>
    </section>
  `,
  styles: `
    .card {
      display: grid;
      gap: 14px;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    h2 {
      font-size: 15px;
      font-weight: 700;
      color: var(--hqs-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .sp {
      font-weight: 700;
      color: var(--hqs-navy);
    }
    .current,
    .empty {
      display: grid;
      gap: 8px;
      padding: 8px 0;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .count {
      font-weight: 600;
    }
    .patient {
      display: flex;
      gap: 10px;
      align-items: baseline;
      flex-wrap: wrap;
      font-size: 14px;
    }
    .patient__name {
      font-weight: 600;
    }
    .small {
      font-size: 13px;
    }
    .commands {
      display: grid;
      gap: 8px;
    }
    .row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 8px;
    }
    .row .hqs-btn {
      padding: 0 10px;
      font-size: 14px;
    }
    .danger:not(:disabled) {
      color: var(--hqs-danger-text);
    }
  `,
})
export class NowServingComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;
  protected readonly maxCalls = environment.maxCalls;

  readonly entry = input<QueueEntryView | null>(null);
  readonly servicePointLabel = input<string>('');
  readonly busy = input<boolean>(false);
  readonly canCallNext = input<boolean>(false);

  readonly callNext = output<void>();
  readonly recall = output<void>();
  readonly skip = output<void>();
  readonly noShow = output<void>();
  readonly serveStart = output<void>();
  readonly done = output<void>();
  /** EC-23: shown for a called or serving priority patient (not STANDARD, not URGENT). */
  readonly removeCategory = output<void>();

  protected canRemoveCategory(): boolean {
    const e = this.entry();
    return !!e && !!e.visit_id && (e.status === 'CALLED' || e.status === 'SERVING')
      && !!e.category && e.category !== 'STANDARD' && e.category !== 'URGENT';
  }

  protected readonly name = computed(() => {
    const e = this.entry();
    return e ? patientName(e) : '';
  });

  protected can(action: 'recall' | 'skip' | 'noShow' | 'serveStart' | 'done'): boolean {
    const status = this.entry()?.status;
    if (!status || this.busy()) return false;
    switch (action) {
      case 'recall':
      case 'skip':
      case 'noShow':
      case 'serveStart':
        return status === 'CALLED';
      case 'done':
        return status === 'CALLED' || status === 'SERVING';
    }
  }
}
