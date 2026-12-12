import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { VisitView, stationName } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { JourneyListComponent, JourneyListStep, journeyHintKey } from '@hqs/ui';
import { labMessage } from './lab-status';

const PREPARING_STAGES = new Set(['SCREENING', 'PREPARATION']);

/** Waiting state: position tiles, now calling, notes, journey and the notification button. */
@Component({
  selector: 'app-waiting-card',
  imports: [JourneyListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.with-banner]': 'calledBanner()' },
  template: `
    @if (calledBanner()) {
      <div class="banner" role="status">
        <span class="banner__icon hqs-icon" aria-hidden="true">notifications_active</span>
        <span class="banner__text">
          <strong>{{ t('tracker.called.banner', { service_point: servicePoint() }) }}</strong>
          <span>{{ stationName() }}</span>
        </span>
      </div>
    }

    <section class="hqs-card status">
      <h2 class="title">{{ title() }}</h2>

      @if (labNote(); as note) {
        <div class="note note--info" data-testid="lab-note">
          <span class="hqs-icon" aria-hidden="true">bloodtype</span>
          <p>{{ t(note) }}</p>
        </div>
      }

      @if (late()) {
        <span class="hqs-chip hqs-chip--amber chip" data-testid="late" [title]="t('tracker.late.hint')">
          <span class="hqs-icon" aria-hidden="true">schedule</span>
          {{ t('tracker.late') }}
        </span>
      }

      @if (pharmacyPreparing()) {
        <span class="hqs-chip hqs-chip--amber chip">
          <span class="hqs-icon" aria-hidden="true">medication</span>
          {{ t('station.type.PHARMACY') }} · {{ stage() }}
        </span>
      }

      @if (!serving() && !labIdle()) {
        <div class="tiles">
          <div class="tile">
            <div class="tile__value">{{ ahead() ?? '–' }}</div>
            <div class="tile__label">{{ t('tracker.ahead_label') }}</div>
          </div>
          <div class="tile">
            <div class="tile__value" data-testid="estimate" [attr.data-source]="estimateSource()"
              [attr.title]="roughEstimate() ? t('tracker.estimate_rough') : null">
              @if (estimateText(); as text) {
                {{ text }}
              } @else {
                –
              }
            </div>
            <div class="tile__label">{{ t('tracker.estimate_label') }}</div>
          </div>
        </div>

        <div class="calling">
          <span class="hqs-icon" aria-hidden="true">campaign</span>
          <p class="now-calling">
            @if (nowCalling()) {
              {{ t('tracker.now_calling', { ticket: nowCalling() }) }}
            } @else {
              {{ t('tracker.now_calling_none') }}
            }
          </p>
        </div>
      }

      @if (held()) {
        <div class="note note--info">
          <span class="hqs-icon" aria-hidden="true">pause_circle</span>
          <p>{{ t('tracker.held') }}</p>
        </div>
      }

      @if (!serving() && !pharmacyPreparing()) {
        <div class="note note--warning">
          <span class="hqs-icon" aria-hidden="true">notifications</span>
          <p>{{ t('tracker.note.cafe') }}</p>
        </div>
      }
    </section>

    <section class="hqs-card journey">
      <h2 class="title title--sm">{{ t('tracker.journey') }}</h2>
      <hqs-journey-list [steps]="steps()" />
    </section>

    <p class="expires">{{ t('tracker.done.expires') }}</p>

    <div class="action">
      <button type="button" class="hqs-btn hqs-btn--primary hqs-btn--block" (click)="notify.emit()">
        <span class="hqs-icon" aria-hidden="true">notifications_active</span>
        {{ t('tracker.notify') }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--hqs-space-md);
    }
    .banner {
      display: flex;
      align-items: flex-start;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-md);
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      font-size: 16px;
      animation: surface-enter 220ms var(--hqs-ease-enter);
    }
    .banner__icon {
      flex: none;
      font-size: 24px;
      margin-top: 2px;
    }
    .banner__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .banner strong {
      font-size: 18px;
      line-height: 26px;
    }
    .status {
    }
    .journey {
    }
    .status,
    .journey {
      display: grid;
      gap: var(--hqs-space-md);
      align-content: start;
      padding: var(--hqs-space-lg);
    }
    .title {
      font-size: 22px;
      font-weight: 700;
      line-height: 30px;
      text-wrap: balance;
    }
    .title--sm {
      font-size: 20px;
      font-weight: 600;
      line-height: 28px;
    }
    .chip {
      justify-self: start;
      height: auto;
      min-height: 32px;
      font-size: 14px;
    }

    /* Stat tiles */
    .tiles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--hqs-space-sm);
    }
    .tile {
      display: grid;
      gap: var(--hqs-space-micro);
      padding: var(--hqs-space-md);
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
    }
    .tile__value {
      font-size: 28px;
      font-weight: 700;
      line-height: 36px;
      letter-spacing: -0.01em;
      font-variant-numeric: tabular-nums lining-nums;
      color: var(--hqs-text);
    }
    .tile__label {
      font-size: 16px;
      line-height: 24px;
      color: var(--hqs-muted);
    }

    /* "Sedang dipanggil" teal line between hairlines */
    .calling {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-xs);
      padding: var(--hqs-space-xs) 0;
      border-top: 1px solid var(--hqs-line);
      border-bottom: 1px solid var(--hqs-line);
      color: var(--hqs-teal);
    }
    .calling .hqs-icon {
      flex: none;
      font-size: 20px;
    }
    .now-calling {
      font-size: 16px;
      font-weight: 600;
      line-height: 24px;
      font-variant-numeric: tabular-nums;
      color: var(--hqs-teal);
    }

    /* Notes */
    .note {
      display: flex;
      align-items: flex-start;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-md);
      border-radius: var(--hqs-radius);
      font-size: 16px;
      line-height: 24px;
    }
    .note .hqs-icon {
      flex: none;
      font-size: 20px;
      margin-top: 2px;
    }
    .note--warning {
      background: var(--hqs-warning-bg);
      border: 1px solid var(--hqs-attention);
      color: var(--hqs-warning-text);
    }
    .note--info {
      background: var(--hqs-teal-soft);
      border: 1px solid var(--hqs-line);
      color: var(--hqs-on-teal-soft);
    }

    /* The one primary action: sticky full-width bar at the bottom on phones */
    .action {
      position: sticky;
      bottom: 0;
      z-index: 5;
      margin: 0 calc(-1 * var(--hqs-gutter)) calc(-1 * var(--hqs-space-lg));
      padding: var(--hqs-space-sm) var(--hqs-gutter)
        calc(var(--hqs-space-sm) + env(safe-area-inset-bottom, 0px));
      background: var(--hqs-surface);
      border-top: 1px solid var(--hqs-line);
      box-shadow: 0 -2px 8px rgba(16, 40, 58, 0.06);
    }
    .expires {
      text-align: center;
      font-size: 16px;
      color: var(--hqs-muted);
    }

    /* Tablet and up (R1 820px): number/status left, journey + action right */
    @media (min-width: 768px) {
      :host {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-template-areas:
          'status journey'
          'status action'
          'status expires';
        grid-template-rows: auto auto 1fr;
        align-items: start;
        column-gap: var(--hqs-space-lg);
        row-gap: var(--hqs-space-md);
      }
      :host(.with-banner) {
        grid-template-areas:
          'banner banner'
          'status journey'
          'status action'
          'status expires';
        grid-template-rows: auto auto auto 1fr;
      }
      .banner {
        grid-area: banner;
      }
      .status {
        grid-area: status;
      }
      .journey {
        grid-area: journey;
      }
      .expires {
        grid-area: expires;
      }
      .action {
        grid-area: action;
        position: static;
        margin: 0;
        padding: 0;
        background: none;
        border: 0;
        box-shadow: none;
      }
    }
    @keyframes surface-enter {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .banner {
        animation: none;
      }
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
  /** off: button offered; busy: subscribing; on: this browser is subscribed. */
  readonly notifyState = input<'off' | 'busy' | 'on'>('off');
  readonly notify = output<void>();

  protected readonly current = computed(() => this.visit().current ?? null);
  protected readonly stationName = computed(() => stationName(this.current()?.station, this.i18n.lang()));
  protected readonly ahead = computed(() => this.current()?.ahead ?? null);
  protected readonly estimate = computed(() => this.current()?.estimate_min ?? null);
  protected readonly estimateSource = computed(() => this.current()?.estimate_source ?? null);
  /** History thin and few served today (spec/02 §7.1): the tile carries a hint. */
  protected readonly roughEstimate = computed(() => this.current()?.estimate_confidence === 'low');
  /** "~15–25 min" from the range (median..P80) when the server sends one; else the single "~N min". */
  protected readonly estimateText = computed(() => {
    const text = estimateLabel(this.current()?.estimate_range, this.estimate());
    if (!text) return null;
    return text.kind === 'range'
      ? this.t('tracker.estimate_range', { low: text.low, high: text.high })
      : this.t('common.minutes.short', { n: text.n });
  });
  protected readonly nowCalling = computed(() => this.current()?.now_calling ?? null);
  protected readonly held = computed(() => this.current()?.held === true);
  /** Late arrival rule (spec/02 §6): called in order of arrival, without priority. */
  protected readonly late = computed(() => this.current()?.late === true);
  protected readonly stage = computed(() => this.current()?.pharmacy_stage ?? null);
  protected readonly serving = computed(() => this.current()?.entry_status === 'SERVING');
  protected readonly pharmacyPreparing = computed(() => {
    const stage = this.stage();
    return !!stage && PREPARING_STAGES.has(stage);
  });

  /** The blood lab step (V16): "Sila ke Makmal darah, Kaunter 2", "Sampel diambil — tunggu keputusan". */
  protected readonly lab = computed(() => labMessage(this.visit(), this.i18n.lang()));
  protected readonly labNote = computed(() => this.lab()?.note ?? null);
  protected readonly labIdle = computed(() => this.lab()?.idle === true);

  protected readonly title = computed(() => {
    if (this.serving()) return this.t('tracker.serving');
    const lab = this.lab();
    if (lab) return this.t(lab.key, lab.params);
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

/** Which estimate the tile shows: a range when low < high, else the single figure (range low or estimate_min). */
export function estimateLabel(
  range: { low: number; high: number } | null | undefined,
  estimateMin: number | null | undefined,
): { kind: 'range'; low: number; high: number } | { kind: 'single'; n: number } | null {
  if (range && typeof range.low === 'number' && typeof range.high === 'number') {
    return range.high > range.low ? { kind: 'range', low: range.low, high: range.high } : { kind: 'single', n: range.low };
  }
  return typeof estimateMin === 'number' ? { kind: 'single', n: estimateMin } : null;
}
