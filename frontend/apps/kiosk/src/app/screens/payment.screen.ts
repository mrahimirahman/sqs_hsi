import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { ApiError, PaymentView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { QrCodeComponent } from '../qr-code.component';

/**
 * Step 2 of 3 when the location collects the fee at check-in (docs/spec/13, SCR-22): the amount from the HIS and the
 * iPayment DuitNow QR for the patient's banking or e-wallet app. The flow polls the payment and moves to the ticket
 * screen when the number is issued; the patient may cancel and go to the counter instead.
 */
@Component({
  selector: 'app-payment-screen',
  imports: [QrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <button type="button" class="hqs-btn hqs-btn--secondary" [disabled]="busy()" (click)="giveUp.emit()">
        ✕ {{ t('kiosk.payment.cancel') }}
      </button>
      <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 2 }) }}</span>
    </header>

    <section class="hqs-card panel" data-testid="payment-screen">
      <h1 class="title">{{ t('kiosk.payment.title') }}</h1>
      <p class="amount" data-testid="payment-amount">RM {{ amountText() }}</p>
      <p class="hqs-muted">{{ t('kiosk.payment.fee') }}</p>

      @if (payment().state === 'PENDING') {
        <div class="qr">
          <app-qr-code [value]="payment().qr_payload || payment().pay_url || ''" [size]="240" [label]="t('kiosk.payment.scan')" />
        </div>
        <p class="scan">{{ t('kiosk.payment.scan') }}</p>
        <p class="hqs-muted methods">{{ t('kiosk.payment.methods') }}</p>
        <div class="hqs-note hqs-note--info waiting" role="status" data-testid="payment-waiting">
          <span class="dot" aria-hidden="true"></span>
          {{ t('kiosk.payment.waiting') }}
          @if (remaining() !== null) {
            <span class="hqs-muted"> · {{ t('kiosk.payment.expires', { min: remaining() }) }}</span>
          }
        </div>
      } @else {
        <div class="hqs-note hqs-note--warning" role="alert" data-testid="payment-ended">
          {{ t('kiosk.payment.state.' + payment().state) }}
        </div>
      }

      @if (errorText()) {
        <div class="hqs-note hqs-note--danger" role="alert">{{ errorText() }}</div>
      }

      <p class="hqs-muted counter">{{ t('kiosk.payment.counter_hint') }}</p>
    </section>
  `,
  styles: `
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }
    .panel {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 8px;
      padding: 28px 24px;
    }
    .title {
      font-size: 28px;
      margin: 0;
    }
    .amount {
      font-size: 64px;
      font-weight: 700;
      line-height: 1;
      margin: 8px 0 0;
      color: #0f766e;
      font-variant-numeric: tabular-nums;
    }
    .qr {
      margin-top: 12px;
      padding: 12px;
      background: #fff;
      border-radius: 12px;
    }
    .scan {
      font-size: 20px;
      font-weight: 600;
      margin: 4px 0 0;
    }
    .methods {
      font-size: 15px;
      margin: 0;
    }
    .waiting {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      margin-top: 12px;
    }
    .dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: #0f766e;
      animation: pulse 1.2s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 0.25; }
      50% { opacity: 1; }
    }
    .counter {
      margin-top: 16px;
      font-size: 15px;
    }
    @media (prefers-reduced-motion: reduce) {
      .dot { animation: none; }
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
