import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { ApiError, CategoryRef, IdentifyResponse, ProblemCodes, RedirectRef } from '@hqs/api';
import { I18nService } from '@hqs/i18n';

/** After identify: masked name, today's appointments, eligibility and the check-in button. */
@Component({
  selector: 'app-result-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <button type="button" class="hqs-btn hqs-btn--secondary" (click)="back.emit()">
        ← {{ t('common.back') }}
      </button>
      <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 1 }) }}</span>
    </header>

    <section class="hqs-card panel">
      <h1 class="title">
        {{ t('kiosk.result.greeting', { name: result().patient.masked_name || '—' }) }}
      </h1>
      <div class="meta">
        @if (result().patient.mrn) {
          <span class="hqs-muted">{{ t('kiosk.result.mrn', { mrn: result().patient.mrn }) }}</span>
        }
        @for (flag of result().priority_flags ?? []; track flag) {
          <span class="hqs-chip hqs-chip--amber">{{ flagLabel(flag) }}</span>
        }
      </div>

      <h2 class="subtitle">{{ t('kiosk.result.appointments') }}</h2>
      @if (result().appointments_today.length) {
        <ul class="appts">
          @for (appt of result().appointments_today; track appt.his_appt_id ?? $index) {
            <li class="appt">
              <span class="appt__time">{{ i18n.formatTime(appt.scheduled_at) || '--:--' }}</span>
              <span class="appt__station">
                <strong>{{ appt.station?.name ?? '—' }}</strong>
                @if (appt.station?.type; as type) {
                  <span class="hqs-muted">{{ t('station.type.' + type) }}</span>
                }
              </span>
              @if (appt.status) {
                <span class="hqs-chip hqs-chip--neutral">{{ appt.status }}</span>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="hqs-muted">{{ t('kiosk.result.none') }}</p>
      }

      @if (redirectText()) {
        <div class="hqs-note hqs-note--warning redirect" role="alert">{{ redirectText() }}</div>
      } @else {
        @if (result().series; as series) {
          <div class="series">
            {{ t('kiosk.series.from') }}
            <strong>{{ local(series.name_ms, series.name_en) || series.code }}</strong>
            @if (local(series.counters_ms, series.counters_en); as counters) {
              <span> · {{ counters }}</span>
            }
          </div>
        }

        @if (result().self_payment && !result().already_checked_in) {
          <p class="hqs-muted self-pay" data-testid="self-payment-hint">{{ t('kiosk.result.self_payment_hint') }}</p>
        }

        @if (declarable().length) {
          <div class="declare">
            @for (cat of declarable(); track cat.code) {
              <button
                type="button"
                class="hqs-btn hqs-btn--lg hqs-btn--block declare__btn"
                [class.hqs-btn--primary]="declared().includes(cat.code)"
                [class.hqs-btn--secondary]="!declared().includes(cat.code)"
                [attr.aria-pressed]="declared().includes(cat.code)"
                [attr.data-category]="cat.code"
                (click)="toggleDeclared.emit(cat.code)"
              >
                {{ declared().includes(cat.code) ? '✓ ' : '' }}{{ t('kiosk.declare.label', { label: inSentence(local(cat.label_ms, cat.label_en) || cat.code) }) }}
              </button>
              @if (cat.requires_proof) {
                <p class="hqs-muted declare__proof">{{ t('kiosk.declare.proof') }}</p>
              }
            }
            @if (priorityHint()) {
              <div class="hqs-note hqs-note--info">{{ t('kiosk.declare.priority_hint') }}</div>
            }
          </div>
        }
      }

      @if (result().already_checked_in) {
        <div class="hqs-note hqs-note--info">{{ t('kiosk.result.already') }}</div>
      } @else if (!result().eligible) {
        <div class="hqs-note hqs-note--warning">
          @if (opensAt()) {
            {{ t('kiosk.result.before_window', { time: i18n.formatTime(opensAt()) }) }}
          } @else {
            {{ t('kiosk.result.not_eligible') }}
          }
        </div>
      }

      @if (errorText()) {
        <div class="hqs-note hqs-note--danger" role="alert">{{ errorText() }}</div>
      }

      @if (redirectText()) {
        <button
          type="button"
          class="hqs-btn hqs-btn--primary hqs-btn--lg hqs-btn--block done"
          (click)="done.emit()"
        >
          {{ t('kiosk.ticket.done') }}
        </button>
      } @else {
        <button
          type="button"
          class="hqs-btn hqs-btn--primary hqs-btn--lg hqs-btn--block checkin"
          [disabled]="!canCheckIn()"
          (click)="checkIn.emit()"
        >
          {{ busy() ? t('common.loading') : result().self_payment ? t('kiosk.result.checkin_pay') : t('kiosk.result.checkin') }}
        </button>
      }
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 20px;
      min-height: 100%;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .panel {
      display: grid;
      gap: 16px;
      padding: 24px;
    }
    .title {
      font-size: 30px;
      font-weight: 700;
      color: var(--hqs-navy);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      font-size: 16px;
    }
    .subtitle {
      font-size: 18px;
      font-weight: 700;
      margin-top: 8px;
    }
    .appts {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    .appt {
      display: grid;
      grid-template-columns: 80px minmax(0, 1fr) auto;
      align-items: center;
      gap: 14px;
      padding: 14px 16px;
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      background: var(--hqs-bg);
      font-size: 18px;
    }
    .appt__time {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--hqs-teal-dark);
    }
    .appt__station {
      display: flex;
      flex-direction: column;
      font-size: 15px;
    }
    .appt__station strong {
      font-size: 18px;
    }
    .series {
      font-size: 20px;
      padding: 14px 16px;
      border-radius: var(--hqs-radius);
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
      color: var(--hqs-navy);
    }
    .series strong {
      color: var(--hqs-teal-dark);
    }
    .redirect {
      font-size: 24px;
      font-weight: 600;
      line-height: 1.35;
    }
    .declare {
      display: grid;
      gap: 8px;
    }
    .declare__btn {
      font-size: 18px;
    }
    .declare__proof {
      font-size: 14px;
      margin: 0 0 4px;
    }
  `,
})
export class ResultScreen {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly result = input.required<IdentifyResponse>();
  readonly busy = input(false);
  readonly canCheckIn = input(false);
  readonly opensAt = input<string | null>(null);
  readonly error = input<ApiError | null>(null);
  /** Redirect in force (identify or a 422 on check-in); replaces the check-in button. */
  readonly redirect = input<RedirectRef | null>(null);
  readonly declared = input<string[]>([]);
  readonly back = output<void>();
  readonly checkIn = output<void>();
  readonly done = output<void>();
  readonly toggleDeclared = output<string>();

  protected readonly redirectText = computed(() => {
    const r = this.redirect();
    return r ? this.local(r.message_ms, r.message_en) : '';
  });

  /** Declarable categories the patient does not already have from the HIS. */
  protected readonly declarable = computed<CategoryRef[]>(() => {
    const has = new Set(this.result().priority_flags ?? []);
    return (this.result().declarable_categories ?? []).filter((c) => !has.has(c.code));
  });

  /**
   * Shown when a category is declared and the patient is not already in a priority category. We
   * do not guess the exact series: the counter verifies the declaration and the server decides.
   */
  protected readonly priorityHint = computed(() => {
    if (!this.declared().length) return false;
    const category = this.result().priority_category;
    return !category || category === 'STANDARD';
  });

  /** Chip label for a priority flag; unknown flags show their code. */
  protected flagLabel(flag: string): string {
    const key = 'kiosk.priority.' + flag;
    const text = this.t(key);
    return text === key ? flag : text;
  }

  /** Pick the BM or EN variant for the current language, falling back to the other. */
  protected local(ms?: string | null, en?: string | null): string {
    const value = this.i18n.lang() === 'en' ? (en || ms) : (ms || en);
    return value ?? '';
  }

  protected readonly errorText = computed(() => {
    const err = this.error();
    if (!err) return '';
    if (err.is(ProblemCodes.BeforeWindow)) {
      return this.t('kiosk.result.before_window', {
        time: this.i18n.formatTime(err.problem.opens_at) || '—',
      });
    }
    if (err.status === 0 || err.status === 401 || err.status === 403) {
      return this.t('kiosk.error.device');
    }
    if (err.is('COUNTER_REQUIRED')) {
      return this.t('kiosk.result.counter_required');
    }
    if (err.is('SELF_PAYMENT_OFF')) {
      return this.t('kiosk.result.self_payment_off');
    }
    return err.problem.detail || this.t('common.error.generic');
  });

  /** Lower-cases the first letter for use mid-sentence ("Saya penderma darah"), but keeps acronyms such as OKU. */
  protected inSentence(label: string): string {
    if (!label || /^[A-Z0-9]{2,}\b/.test(label)) return label;
    return label.charAt(0).toLowerCase() + label.slice(1);
  }
}
