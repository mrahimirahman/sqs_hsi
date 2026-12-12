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
    <div class="ns">
      <section class="hc-panel ns__call" [attr.aria-label]="t('staff.call.next')">
        <div class="hc-panel__bar">
          <span>{{ t('staff.call.service_point') }}</span>
        </div>
        <div class="hc-panel__body">
          <div class="ns__room">
            <span class="ns__sp">
              <span class="hqs-icon" aria-hidden="true">meeting_room</span>
              <span>{{ servicePointLabel() }}</span>
            </span>
            <button
              type="button"
              class="hqs-btn his-btn--neutral ns__pause"
              data-testid="pause-toggle"
              [attr.data-action]="paused() ? 'resume' : 'pause'"
              [attr.aria-pressed]="paused()"
              [disabled]="busy() || (!paused() && !!entry())"
              [title]="paused() ? '' : t(entry() ? 'staff.call.pause.busy_hint' : 'staff.call.pause.hint')"
              (click)="togglePause.emit()"
            >
              <span class="hqs-icon" aria-hidden="true">{{ paused() ? 'play_circle' : 'pause_circle' }}</span>
              <span>{{ t(paused() ? 'staff.call.resume' : 'staff.call.pause') }}</span>
            </button>
          </div>
          @if (paused()) {
            <div class="ns__paused" role="status" data-testid="paused-banner">
              <span class="hqs-icon" aria-hidden="true">pause_circle</span>
              <span class="ns__paused-text">{{ t('staff.call.paused_banner') }}</span>
              @if (pausedAt(); as at) {
                <span class="ns__paused-since">{{ t('staff.call.paused_since', { time: i18n.formatTime(at) }) }}</span>
              }
              @if (pauseReason(); as reason) {
                <span class="ns__paused-since">· {{ reason }}</span>
              }
            </div>
          }
          <button
            type="button"
            class="hqs-btn hqs-btn--primary hqs-btn--block ns__next"
            data-action="call-next"
            [disabled]="!canCallNext()"
            (click)="callNext.emit()"
          >
            <span class="hqs-icon" aria-hidden="true">notifications_active</span>
            <span>{{ t('staff.call.next') }}</span>
          </button>
          @if (previewLoaded()) {
            <div class="ns__preview" data-testid="next-preview" [attr.data-ticket]="nextEntry()?.ticket ?? ''" aria-live="polite">
              @if (nextEntry(); as n) {
                <span class="hqs-icon" aria-hidden="true">schedule</span>
                <strong class="ns__preview-text">{{ t('staff.call.next_preview', { ticket: n.ticket }) }}</strong>
              } @else {
                <span class="hqs-muted">{{ t('staff.call.next_preview.none') }}</span>
              }
            </div>
          }
        </div>
      </section>

      <section class="hc-panel" aria-labelledby="ns-heading">
        <h2 id="ns-heading" class="hc-panel__bar">{{ t('staff.call.now_serving') }}</h2>
        <div class="hc-panel__body">
          @if (entry(); as e) {
            <div class="current" data-testid="current">
              <hqs-ticket [ticket]="e.ticket" [size]="40" />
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
                    <span>{{ t('staff.grid.mrn', { mrn: e.patient.mrn }) }}</span>
                  }
                </div>
              }
            </div>
          } @else {
            <div class="current empty">
              <hqs-ticket ticket="" [size]="40" />
              <div>
                <p class="hqs-muted">{{ t('staff.call.nobody', { sp: servicePointLabel() }) }}</p>
                <p class="hqs-muted small">{{ t('staff.call.nobody.hint') }}</p>
              </div>
            </div>
          }

          <div class="commands">
            <button type="button" class="hqs-btn hqs-btn--primary" data-action="done" [disabled]="!can('done')" (click)="done.emit()">
              <span class="hqs-icon" aria-hidden="true">check</span>
              <span>{{ t('staff.call.done') }}</span>
            </button>
            <button type="button" class="hqs-btn his-btn--neutral" data-action="serve-start" [disabled]="!can('serveStart')" (click)="serveStart.emit()">
              {{ t('staff.call.serve_start') }}
            </button>
            <button type="button" class="hqs-btn his-btn--neutral" data-action="recall" [disabled]="!can('recall')" (click)="recall.emit()">
              {{ t('staff.call.recall') }}
            </button>
            <button type="button" class="hqs-btn his-btn--neutral" data-action="skip" [disabled]="!can('skip')" (click)="skip.emit()">
              {{ t('staff.call.skip') }}
            </button>
            <button type="button" class="hqs-btn hqs-btn--danger" data-action="no-show" [disabled]="!can('noShow')" (click)="noShow.emit()">
              {{ t('staff.call.no_show') }}
            </button>
            @if (canRemoveCategory()) {
              <button type="button" class="hqs-btn his-btn--neutral" data-action="remove-category" [disabled]="busy()"
                      [title]="t('staff.call.remove_category.hint')" (click)="removeCategory.emit()">
                {{ t('staff.call.remove_category') }}
              </button>
            }
          </div>
        </div>
      </section>
    </div>
  `,
  styles: `
    .ns {
      display: grid;
      grid-template-columns: minmax(240px, 1fr) minmax(0, 2.5fr);
      gap: 12px;
      align-items: start;
    }
    .ns__sp {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 16px;
      font-weight: 700;
      color: #222;
    }
    .ns__next {
      min-height: 44px;
      font-size: 16px;
    }
    .ns__room {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ns__pause {
      min-height: 30px;
      padding: 0 10px;
    }
    .ns__paused {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 8px;
      padding: 6px 10px;
      border: 1px solid var(--hqs-warning-border);
      border-left-width: 4px;
      border-radius: 4px;
      background: var(--hqs-warning-bg);
      color: var(--hqs-warning-text);
    }
    .ns__paused-text {
      font-weight: 700;
    }
    .ns__paused-since {
      font-size: 13px;
    }
    .ns__preview {
      display: flex;
      align-items: baseline;
      gap: 6px;
      font-size: 14px;
      color: #333;
    }
    .ns__preview .hqs-icon {
      font-size: 18px;
      align-self: center;
    }
    .ns__preview-text {
      font-variant-numeric: tabular-nums;
      color: #222;
    }
    .current {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px 16px;
    }
    .meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 10px;
    }
    .count {
      font-weight: 700;
    }
    .patient {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 10px;
      flex-basis: 100%;
      color: #333;
    }
    .patient__name {
      color: #2c3fd1;
      font-weight: 600;
      text-transform: uppercase;
    }
    .small {
      font-size: 13px;
    }
    .commands {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding-top: 10px;
      border-top: 1px solid #d0d4dc;
    }
    @media (max-width: 960px) {
      .ns {
        grid-template-columns: 1fr;
      }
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
  /** Room on break ("Rehat", API-S23): amber banner, Call next disabled by the page. */
  readonly paused = input<boolean>(false);
  readonly pausedAt = input<string | null>(null);
  readonly pauseReason = input<string | null>(null);
  /** API-S25: who call-next would pick now; shown once the preview has loaded. */
  readonly nextEntry = input<QueueEntryView | null>(null);
  readonly previewLoaded = input<boolean>(false);

  readonly callNext = output<void>();
  readonly togglePause = output<void>();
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
