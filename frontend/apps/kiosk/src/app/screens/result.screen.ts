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
import { seriesBadgeClass } from '../series-badge';

/**
 * After identify (SQS HSI K3): masked name, today's appointments, series, declarations, eligibility and the one
 * check-in button, kept in view in the footer bar beside Back.
 */
@Component({
  selector: 'app-result-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'kiosk-screen' },
  template: `
    <main class="kiosk-main main">
      <div class="intro">
        <h1 class="kiosk-title">
          {{ t('kiosk.result.greeting', { name: result().patient.masked_name || '—' }) }}
        </h1>
        <div class="meta">
          <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 1 }) }}</span>
          @if (result().patient.mrn) {
            <span class="kiosk-muted">{{ t('kiosk.result.mrn', { mrn: result().patient.mrn }) }}</span>
          }
          @for (flag of result().priority_flags ?? []; track flag) {
            <span class="hqs-chip hqs-chip--amber">{{ flagLabel(flag) }}</span>
          }
        </div>
      </div>

      <section class="hqs-card panel">
        <div class="row">
          <div class="row__head">
            <span class="row__icon hqs-icon" aria-hidden="true">event_available</span>
            <h2 class="subtitle">{{ t('kiosk.result.appointments') }}</h2>
          </div>
          @if (result().appointments_today.length) {
            <ul class="appts">
              @for (appt of result().appointments_today; track appt.his_appt_id ?? $index) {
                <li class="appt">
                  <span class="appt__time">{{ i18n.formatTime(appt.scheduled_at) || '--:--' }}</span>
                  <span class="appt__station">
                    <strong>{{ local(appt.station?.name, appt.station?.name_en) || '—' }}</strong>
                    @if (appt.station?.type; as type) {
                      <span class="kiosk-muted">{{ t('station.type.' + type) }}</span>
                    }
                  </span>
                  @if (appt.status) {
                    <span class="hqs-chip hqs-chip--neutral">{{ appt.status }}</span>
                  }
                </li>
              }
            </ul>
          } @else {
            <p class="kiosk-muted">{{ t('kiosk.result.none') }}</p>
          }
        </div>

        @if (redirectText()) {
          <div class="hqs-note hqs-note--warning kiosk-note redirect" role="alert">
            <span class="hqs-icon" aria-hidden="true">directions</span>
            <span>{{ redirectText() }}</span>
          </div>
        } @else {
          @if (result().series; as series) {
            <div class="row">
              <div class="series">
                <span [class]="seriesBadgeClass(series.code)" aria-hidden="true">{{ series.code }}</span>
                <span>
                  {{ t('kiosk.series.from') }}
                  <strong>{{ local(series.name_ms, series.name_en) || series.code }}</strong>
                  @if (local(series.counters_ms, series.counters_en); as counters) {
                    <span> · {{ counters }}</span>
                  }
                </span>
              </div>
            </div>
          }

          @if (declarable().length) {
            <div class="row declare">
              @for (cat of declarable(); track cat.code) {
                <button
                  type="button"
                  class="declare__btn kiosk-press"
                  [class.declare__btn--on]="declared().includes(cat.code)"
                  [attr.aria-pressed]="declared().includes(cat.code)"
                  [attr.data-category]="cat.code"
                  (click)="toggleDeclared.emit(cat.code)"
                >
                  <span class="declare__box hqs-icon" aria-hidden="true">{{
                    declared().includes(cat.code) ? 'check_box' : 'check_box_outline_blank'
                  }}</span>
                  <span>{{ t('kiosk.declare.label', { label: inSentence(local(cat.label_ms, cat.label_en) || cat.code) }) }}</span>
                </button>
                @if (cat.requires_proof) {
                  <p class="kiosk-muted declare__proof">{{ t('kiosk.declare.proof') }}</p>
                }
              }
              @if (priorityHint()) {
                <div class="hqs-note hqs-note--info kiosk-note">
                  <span class="hqs-icon" aria-hidden="true">info</span>
                  <span>{{ t('kiosk.declare.priority_hint') }}</span>
                </div>
              }
            </div>
          }

          @if (result().self_payment && !result().already_checked_in) {
            <div class="row row--pay">
              <span class="row__icon row__icon--muted hqs-icon" aria-hidden="true">payments</span>
              <p class="kiosk-muted self-pay" data-testid="self-payment-hint">{{ t('kiosk.result.self_payment_hint') }}</p>
            </div>
          }
        }
      </section>

      @if (result().already_checked_in) {
        <div class="hqs-note hqs-note--info kiosk-note">
          <span class="hqs-icon" aria-hidden="true">info</span>
          <span>{{ t('kiosk.result.already') }}</span>
        </div>
      } @else if (!result().eligible) {
        <div class="hqs-note hqs-note--warning kiosk-note">
          <span class="hqs-icon" aria-hidden="true">schedule</span>
          <span>
            @if (opensAt()) {
              {{ t('kiosk.result.before_window', { time: i18n.formatTime(opensAt()) }) }}
            } @else {
              {{ t('kiosk.result.not_eligible') }}
            }
          </span>
        </div>
      }

      @if (errorText()) {
        <div class="hqs-note hqs-note--danger kiosk-note" role="alert">
          <span class="hqs-icon" aria-hidden="true">error</span>
          <span>{{ errorText() }}</span>
        </div>
      }

    </main>

    <footer class="kiosk-foot foot">
      <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--lg" (click)="back.emit()">
        <span class="hqs-icon" aria-hidden="true">arrow_back</span>
        {{ t('common.back') }}
      </button>
      @if (redirectText()) {
        <button
          type="button"
          class="hqs-btn hqs-btn--primary hqs-btn--lg done"
          (click)="done.emit()"
        >
          {{ t('kiosk.ticket.done') }}
        </button>
      } @else {
        <button
          type="button"
          class="hqs-btn hqs-btn--primary hqs-btn--lg checkin"
          [disabled]="!canCheckIn()"
          (click)="checkIn.emit()"
        >
          @if (busy()) {
            <span class="hqs-icon kiosk-spin" aria-hidden="true">progress_activity</span>
          }
          {{ busy() ? t('common.loading') : result().self_payment ? t('kiosk.result.checkin_pay') : t('kiosk.result.checkin') }}
        </button>
      }
    </footer>
  `,
  styles: `
    .main {
      max-width: 768px;
    }
    .intro {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-xs);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--hqs-space-sm);
      align-items: center;
    }
    .panel {
      display: flex;
      flex-direction: column;
      padding: var(--hqs-space-xs) var(--hqs-space-xl);
    }
    .row {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-md) 0;
      border-bottom: 1px solid var(--hqs-line);
    }
    .row:last-child {
      border-bottom: 0;
    }
    .row__head {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-md);
    }
    .row__icon {
      flex: none;
      font-size: 30px;
      color: var(--hqs-teal);
    }
    .row__icon--muted {
      color: var(--hqs-muted);
    }
    .subtitle {
      font-size: 24px;
      line-height: 34px;
      font-weight: 700;
    }
    .appts {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--hqs-space-sm);
    }
    .appt {
      display: grid;
      grid-template-columns: 96px minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--hqs-space-md);
      padding: var(--hqs-space-md);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      background: var(--hqs-bg);
    }
    .appt__time {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--hqs-teal-dark);
    }
    .appt__station {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .appt__station strong {
      font-weight: 700;
    }
    .series {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-md);
      color: var(--hqs-text);
    }
    .series .hqs-series {
      flex: none;
    }
    .redirect {
      margin: var(--hqs-space-lg) 0;
      font-weight: 600;
    }
    .declare {
      gap: var(--hqs-space-xs);
    }
    .declare__btn {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-md);
      width: 100%;
      min-height: var(--hqs-btn-h-lg);
      padding: var(--hqs-space-sm) var(--hqs-space-lg);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-bg);
      color: var(--hqs-text);
      font-size: 24px;
      line-height: 32px;
      text-align: left;
      cursor: pointer;
    }
    .declare__btn--on {
      border-color: var(--hqs-teal);
      background: var(--hqs-teal-soft);
      color: var(--hqs-on-teal-soft);
      font-weight: 600;
    }
    .declare__box {
      flex: none;
      font-size: 34px;
      color: var(--hqs-border-strong);
    }
    .declare__btn--on .declare__box {
      color: var(--hqs-teal);
    }
    .declare__proof {
      margin: 0 0 var(--hqs-space-xs) var(--hqs-space-md);
    }
    /* The one primary action stays in view in the footer bar, beside Back. */
    .foot .checkin,
    .foot .done {
      flex: 1;
    }
    .row--pay {
      flex-direction: row;
      align-items: flex-start;
      gap: var(--hqs-space-md);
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

  protected readonly seriesBadgeClass = seriesBadgeClass;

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
