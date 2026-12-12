import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { ApiError, PaymentView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { QrCodeComponent } from '../qr-code.component';

/**
 * Step 2 of 3 when the location collects the fee at check-in (docs/spec/13, SCR-22; SQS HSI K4): the amount from the
 * HIS and the iPayment DuitNow QR for the patient's banking or e-wallet app. The flow polls the payment and moves to
 * the ticket screen when the number is issued; the patient may cancel and go to the counter instead.
 */
@Component({
  selector: 'app-payment-screen',
  imports: [QrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'kiosk-screen' },
  template: `
    <main class="kiosk-main main">
      <section class="pay" data-testid="payment-screen">
        <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 2 }) }}</span>
        <h1 class="kiosk-title">{{ t('kiosk.payment.title') }}</h1>
        <p class="amount" data-testid="payment-amount">RM {{ amountText() }}</p>
        <p class="kiosk-muted">{{ t('kiosk.payment.fee') }}</p>

        @if (payment().state === 'PENDING') {
          <div class="qr">
            <span class="qr__tag">{{ t('kiosk.payment.qr_label') }}</span>
            <app-qr-code [value]="payment().qr_payload || payment().pay_url || ''" [size]="216" [label]="t('kiosk.payment.scan')" />
          </div>
          <p class="scan">{{ t('kiosk.payment.scan') }}</p>
          <p class="kiosk-muted methods">{{ t('kiosk.payment.methods') }}</p>
          <div class="hqs-note hqs-note--info waiting" role="status" data-testid="payment-waiting">
            <span class="hqs-icon kiosk-spin waiting__icon" aria-hidden="true">progress_activity</span>
            <span>
              {{ t('kiosk.payment.waiting') }}
              @if (remaining() !== null) {
                <span class="waiting__left"> · {{ t('kiosk.payment.expires', { min: remaining() }) }}</span>
              }
            </span>
          </div>
        } @else {
          <div class="hqs-note hqs-note--warning kiosk-note ended" role="alert" data-testid="payment-ended">
            <span class="hqs-icon" aria-hidden="true">warning</span>
            <span>{{ t('kiosk.payment.state.' + payment().state) }}</span>
          </div>
        }

        @if (errorText()) {
          <div class="hqs-note hqs-note--danger kiosk-note ended" role="alert">
            <span class="hqs-icon" aria-hidden="true">error</span>
            <span>{{ errorText() }}</span>
          </div>
        }

        <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--lg hqs-btn--block cancel" [disabled]="busy()" (click)="giveUp.emit()">
          <span class="hqs-icon" aria-hidden="true">close</span>
          {{ t('kiosk.payment.cancel') }}
        </button>
        <p class="kiosk-muted counter">{{ t('kiosk.payment.counter_hint') }}</p>
      </section>
    </main>
  `,
  styles: `
    .main {
      max-width: 720px;
      justify-content: center;
      padding-top: var(--hqs-space-lg);
      padding-bottom: var(--hqs-space-lg);
    }
    .pay {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: var(--hqs-space-xs);
    }
    .amount {
      font-size: 56px;
      line-height: 64px;
      font-weight: 800;
      letter-spacing: -1.5px;
      font-variant-numeric: tabular-nums lining-nums;
      color: var(--hqs-teal-dark);
    }
    .qr {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--hqs-space-sm);
      margin-top: var(--hqs-space-xs);
      padding: var(--hqs-space-md);
      background: var(--hqs-surface);
      border: 2px solid var(--hqs-line);
      border-radius: var(--hqs-radius-lg);
    }
    .qr__tag {
      padding: var(--hqs-space-micro) var(--hqs-space-md);
      border-radius: var(--hqs-radius-pill);
      background: var(--hqs-navy);
      color: var(--hqs-on-dark);
      font-size: 18px;
      line-height: 26px;
      font-weight: 600;
    }
    .qr app-qr-code {
      border: 0;
      padding: 0;
    }
    .scan {
      font-weight: 600;
      text-wrap: balance;
    }
    .waiting {
      display: inline-flex;
      align-items: center;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-sm) var(--hqs-space-lg);
      border-radius: var(--hqs-radius-lg);
      border: 1px solid var(--hqs-line);
      text-align: left;
      background: var(--hqs-series-a-bg);
      color: var(--hqs-on-series-a-bg);
      font-variant-numeric: tabular-nums;
    }
    .waiting__icon {
      flex: none;
      font-size: 30px;
      color: var(--hqs-teal);
    }
    .ended {
      width: 100%;
      text-align: left;
    }
    .cancel {
      max-width: 448px;
      margin-top: var(--hqs-space-xs);
    }
    .counter {
      text-wrap: balance;
    }
  `,
})
export class PaymentScreen {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly payment = input.required<PaymentView>();
  readonly busy = input(false);
  readonly error = input<ApiError | null>(null);
  readonly now = input<number>(Date.now());
  readonly giveUp = output<void>();

  protected readonly tick = signal(Date.now());

  protected readonly amountText = computed(() => {
    const n = Number(this.payment().amount ?? 0);
    return Number.isFinite(n) ? n.toFixed(2) : '0.00';
  });

  /** Minutes left on the hosted page, from `expires_at`; null when the gateway gave none. */
  protected readonly remaining = computed(() => {
    const exp = this.payment().expires_at;
    if (!exp) return null;
    const ms = new Date(exp).getTime() - this.now();
    return Math.max(0, Math.ceil(ms / 60000));
  });

  protected readonly errorText = computed(() => {
    const err = this.error();
    if (!err) return '';
    if (err.status === 0 || err.status === 401 || err.status === 403) return this.t('kiosk.error.device');
    return err.problem.detail || this.t('common.error.generic');
  });
}
