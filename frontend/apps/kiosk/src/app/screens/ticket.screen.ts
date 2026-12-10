import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { I18nService } from '@hqs/i18n';
import {
  JourneyListComponent,
  JourneyListStep,
  journeyHintKey,
  TicketComponent,
  ToastService,
} from '@hqs/ui';
import { environment } from '../../environments/environment';
import { KioskTicket } from '../kiosk-flow.service';
import { QrCodeComponent } from '../qr-code.component';

/** Step 2 of 2: the ticket, QR to the tracker, the journey and the actions; auto-returns after 20 s. */
@Component({
  selector: 'app-ticket-screen',
  imports: [TicketComponent, JourneyListComponent, QrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <span class="hqs-chip hqs-chip--success">{{ t('kiosk.step', { n: 2 }) }}</span>
      <span class="hqs-muted countdown">{{ t('kiosk.ticket.auto_return', { s: remaining() }) }}</span>
    </header>

    @if (ticket().existing) {
      <div class="hqs-note hqs-note--info">{{ t('kiosk.ticket.existing') }}</div>
    }

    <section class="hqs-card hero">
      <div class="hero__ticket">
        <hqs-ticket [ticket]="ticket().ticket" [caption]="t('kiosk.ticket.title')" [size]="96" />
        @if (seriesLine()) {
          <p class="series">{{ seriesLine() }}</p>
        }
        <p class="one-number">
          {{ t('kiosk.ticket.one_number', { n: appointmentCount() }) }}
        </p>
        @if (ticket().issued_at) {
          <p class="hqs-muted">{{ t('kiosk.ticket.issued', { time: i18n.formatTime(ticket().issued_at) }) }}</p>
        }
        @if (ticket().receipt_no) {
          <p class="hqs-chip hqs-chip--success receipt" data-testid="receipt">{{ t('kiosk.ticket.receipt', { no: ticket().receipt_no }) }}</p>
        } @else if (ticket().exempt) {
          <p class="hqs-chip hqs-chip--neutral receipt" data-testid="exempt">{{ t('kiosk.ticket.exempt') }}</p>
        }
      </div>
      <div class="hero__qr">
        <app-qr-code [value]="ticket().tracker_url" [size]="200" [label]="t('kiosk.ticket.scan')" />
        <p class="scan">{{ t('kiosk.ticket.scan') }}</p>
      </div>
    </section>

    <section class="hqs-card">
      <h2 class="subtitle">{{ t('kiosk.ticket.journey') }}</h2>
      <hqs-journey-list [steps]="steps()" />
    </section>

    <div class="actions">
      <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--lg" (click)="sendLink()">
        {{ t('kiosk.ticket.send') }}
      </button>
      <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--lg" (click)="print()">
        {{ t('kiosk.ticket.print') }}
      </button>
      <button type="button" class="hqs-btn hqs-btn--primary hqs-btn--lg" (click)="done.emit()">
        {{ t('kiosk.ticket.done') }}
      </button>
    </div>

    <!-- Print view: only this block is visible when printing (see styles.scss). -->
    <section class="print-ticket">
      <div class="print-ticket__hospital">{{ t('common.hospital') }}</div>
      <div class="print-ticket__number">{{ ticket().ticket }}</div>
      @if (seriesLine()) {
        <div class="print-ticket__series">{{ seriesLine() }}</div>
      }
      <div class="print-ticket__qr">
        <app-qr-code [value]="ticket().tracker_url" [size]="160" />
      </div>
      <div class="print-ticket__url">{{ ticket().tracker_url }}</div>
      <ol class="print-ticket__journey">
        @for (step of steps(); track step.seq) {
          <li>{{ step.station.name }}@if (step.hint) {<span> · {{ step.hint }}</span>}</li>
        }
      </ol>
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-height: 100%;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .countdown {
      font-size: 15px;
      font-variant-numeric: tabular-nums;
    }
    .hero {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 24px;
      align-items: center;
      padding: 24px;
    }
    .hero__ticket {
      display: grid;
      gap: 8px;
    }
    .series {
      font-size: 24px;
      font-weight: 700;
      color: var(--hqs-navy);
    }
    .one-number {
      font-size: 20px;
      font-weight: 600;
      color: var(--hqs-teal-dark);
    }
    .hero__qr {
      display: grid;
      justify-items: center;
      gap: 8px;
      max-width: 240px;
    }
    .scan {
      font-size: 14px;
      text-align: center;
      color: var(--hqs-muted);
    }
    .subtitle {
      font-size: 18px;
      font-weight: 700;
      margin-bottom: 12px;
    }
    .actions {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin-top: auto;
    }
    .actions .hqs-btn {
      font-size: 18px;
    }
    .print-ticket {
      display: none;
    }
  `,
})
export class TicketScreen {
  protected readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly t = this.i18n.t;

  readonly ticket = input.required<KioskTicket>();
  readonly done = output<void>();

  protected readonly remaining = signal(environment.ticketReturnSeconds);

  /** "Pangkal 2 · Kaunter 5–7" in the current language; empty for an existing ticket (no series). */
  protected readonly seriesLine = computed(() => {
    const series = this.ticket().series;
    if (!series) return '';
    const en = this.i18n.lang() === 'en';
    const name = (en ? series.name_en || series.name_ms : series.name_ms || series.name_en) || series.code;
    const counters = en ? series.counters_en || series.counters_ms : series.counters_ms || series.counters_en;
    return counters ? `${name} · ${counters}` : name;
  });

  protected readonly appointmentCount = computed(
    () => this.ticket().journey.filter((step) => !!step.appointment_at).length || this.ticket().journey.length,
  );

  protected readonly steps = computed<JourneyListStep[]>(() => {
    const journey = this.ticket().journey;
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

  constructor() {
    const timer = setInterval(() => {
      const next = this.remaining() - 1;
      this.remaining.set(Math.max(0, next));
      if (next <= 0) {
        clearInterval(timer);
        this.done.emit();
      }
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected sendLink(): void {
    this.toast.show(this.t('kiosk.ticket.send.toast'));
  }

  protected print(): void {
    window.print();
  }
}
