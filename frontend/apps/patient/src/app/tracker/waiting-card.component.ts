import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { VisitView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { JourneyListComponent, JourneyListStep, journeyHintKey } from '@hqs/ui';

const PREPARING_STAGES = new Set(['SCREENING', 'PREPARATION']);

/** Waiting state: position tiles, now calling, notes, journey and the notification button. */
@Component({
  selector: 'app-waiting-card',
  imports: [JourneyListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (calledBanner()) {
      <div class="banner" role="status">
        <strong>{{ t('tracker.called.banner', { service_point: servicePoint() }) }}</strong>
        <span>{{ stationName() }}</span>
      </div>
    }

    <section class="hqs-card">
      <h2 class="title">{{ title() }}</h2>

      @if (pharmacyPreparing()) {
        <span class="hqs-chip hqs-chip--amber">{{ t('station.type.PHARMACY') }} · {{ stage() }}</span>
      }

      @if (!serving()) {
        <div class="hqs-tiles tiles">
          <div class="hqs-tile">
            <div class="hqs-tile__value">{{ ahead() ?? '–' }}</div>
            <div class="hqs-tile__label">{{ t('tracker.ahead_label') }}</div>
          </div>
          <div class="hqs-tile">
            <div class="hqs-tile__value">
              @if (estimate() !== null) {
                {{ t('common.minutes.short', { n: estimate() }) }}
              } @else {
                –
              }
            </div>
            <div class="hqs-tile__label">{{ t('tracker.estimate_label') }}</div>
          </div>
        </div>

        <p class="now-calling">
          @if (nowCalling()) {
            {{ t('tracker.now_calling', { ticket: nowCalling() }) }}
          } @else {
            {{ t('tracker.now_calling_none') }}
          }
        </p>
      }

      @if (held()) {
        <div class="hqs-note hqs-note--info note">{{ t('tracker.held') }}</div>
      }

      @if (!serving() && !pharmacyPreparing()) {
        <div class="hqs-note hqs-note--warning note">{{ t('tracker.note.cafe') }}</div>
      }
    </section>

    <section class="hqs-card">
      <h2 class="title title--sm">{{ t('tracker.journey') }}</h2>
      <hqs-journey-list [steps]="steps()" />
    </section>

    <button type="button" class="hqs-btn hqs-btn--primary hqs-btn--block" (click)="notify.emit()">
      {{ t('tracker.notify') }}
    </button>
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }
    .banner {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 14px 16px;
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      font-size: 15px;
    }
    .banner strong {
      font-size: 18px;
    }
    .title {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .title--sm {
      font-size: 16px;
      margin-bottom: 10px;
    }
    .hqs-chip {
      margin-top: 8px;
    }
    .tiles {
      margin-top: 14px;
    }
    .now-calling {
      margin-top: 12px;
      font-weight: 600;
      color: var(--hqs-teal-dark);
    }
    .note {
      margin-top: 12px;
    }
  `,
})
export class WaitingCardComponent {
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly visit = input.required<VisitView>();
  /** True once the patient acknowledged a call: show the compact banner on top. */
  readonly calledBanner = input(false);
  readonly servicePoint = input('');
  readonly notify = output<void>();

  protected readonly current = computed(() => this.visit().current ?? null);
  protected readonly stationName = computed(() => this.current()?.station?.name ?? '');
  protected readonly ahead = computed(() => this.current()?.ahead ?? null);
  protected readonly estimate = computed(() => this.current()?.estimate_min ?? null);
  protected readonly nowCalling = computed(() => this.current()?.now_calling ?? null);
  protected readonly held = computed(() => this.current()?.held === true);
  protected readonly stage = computed(() => this.current()?.pharmacy_stage ?? null);
  protected readonly serving = computed(() => this.current()?.entry_status === 'SERVING');
  protected readonly pharmacyPreparing = computed(() => {
    const stage = this.stage();
    return !!stage && PREPARING_STAGES.has(stage);
  });

  protected readonly title = computed(() => {
    if (this.serving()) return this.t('tracker.serving');
    if (this.pharmacyPreparing()) return this.t('tracker.pharmacy.preparing');
    if (this.stage() === 'READY') return this.t('tracker.pharmacy.ready');
    return this.t('tracker.waiting_at', { station: this.stationName() });
  });

  protected readonly steps = computed<JourneyListStep[]>(() => {
    const journey = this.visit().journey ?? [];
    return journey.map((step, i) => {
      const key = journeyHintKey(step, i === journey.length - 1);
      return {
        seq: step.seq,
        station: step.station,
        status: step.status,
        hint: key ? this.t(key) : null,
        detail: this.i18n.formatTime(step.appointment_at),
      };
    });
  });
}
