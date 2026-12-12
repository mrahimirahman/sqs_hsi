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
import { seriesBadgeClass } from '../series-badge';

/**
 * Step 2 of 2 (SQS HSI K5): the slip preview (number, series, QR to the tracker, receipt) beside the journey and the
 * actions; auto-returns after 20 s.
 */
@Component({
  selector: 'app-ticket-screen',
  imports: [TicketComponent, JourneyListComponent, QrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'kiosk-screen' },
  template: `
    <main class="kiosk-main main">
      @if (ticket().existing) {
        <div class="hqs-note hqs-note--info kiosk-note">
          <span class="hqs-icon" aria-hidden="true">info</span>
          <span>{{ t('kiosk.ticket.existing') }}</span>
        </div>
      }

      <div class="cols">
        <article class="hqs-card slip">
          <div class="slip__head">
            <p class="slip__hospital">{{ t('common.hospital') }}</p>
            <p class="slip__caption">{{ t('kiosk.ticket.title') }}</p>
            <hqs-ticket [ticket]="ticket().ticket" [size]="72" />
            @if (seriesLine()) {
              <p class="series">
                <span [class]="seriesBadgeClass(ticket().series?.code)" aria-hidden="true">{{ ticket().series?.code }}</span>
                <span>{{ seriesLine() }}</span>
              </p>
            }
            @if (ticket().issued_at) {
              <p class="kiosk-muted issued">{{ t('kiosk.ticket.issued', { time: i18n.formatTime(ticket().issued_at) }) }}</p>
            }
          </div>
          <div class="slip__qr">
            <app-qr-code [value]="ticket().tracker_url" [size]="176" [label]="t('kiosk.ticket.scan')" />
            <p class="scan">{{ t('kiosk.ticket.scan') }}</p>
          </div>
          @if (ticket().receipt_no) {
            <p class="hqs-chip hqs-chip--success receipt" data-testid="receipt">{{ t('kiosk.ticket.receipt', { no: ticket().receipt_no }) }}</p>
          } @else if (ticket().exempt) {
            <p class="hqs-chip hqs-chip--neutral receipt" data-testid="exempt">{{ t('kiosk.ticket.exempt') }}</p>
          }
          @if (familyMembers(); as members) {
            <div class="family" data-testid="family">
              <p class="kiosk-muted family__title">{{ t('kiosk.ticket.family', { n: members.length }) }}</p>
              <p class="family__tickets">
                @for (m of members; track m.visit_id) {
                  <span class="hqs-chip" [class.hqs-chip--success]="m.current" [class.hqs-chip--neutral]="!m.current">{{ m.ticket }}</span>
                }
              </p>
            </div>
          }
        </article>

        <section class="side">
          <span class="hqs-chip hqs-chip--success step">{{ t('kiosk.step', { n: 2 }) }}</span>
          <p class="one-number">
            {{ t('kiosk.ticket.one_number', { n: appointmentCount() }) }}
          </p>

          <div class="hqs-card journey">
            <h2 class="subtitle">{{ t('kiosk.ticket.journey') }}</h2>
            <hqs-journey-list [steps]="steps()" />
          </div>

          <div class="actions">
            <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--block" (click)="sendLink()">
              <span class="hqs-icon" aria-hidden="true">sms</span>
              {{ t('kiosk.ticket.send') }}
            </button>
            <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--block" (click)="print()">
              <span class="hqs-icon" aria-hidden="true">print</span>
              {{ t('kiosk.ticket.print') }}
            </button>
            @if (canAddFamily()) {
              <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--block" data-testid="add-family" (click)="addFamily.emit()">
                <span class="hqs-icon" aria-hidden="true">family_restroom</span>
                {{ t('kiosk.ticket.add_family') }}
              </button>
            }
            <button type="button" class="hqs-btn hqs-btn--primary hqs-btn--lg hqs-btn--block" (click)="done.emit()">
              <span class="hqs-icon" aria-hidden="true">check_circle</span>
              {{ t('kiosk.ticket.done') }}
            </button>
            <p class="countdown">{{ t('kiosk.ticket.auto_return', { s: remaining() }) }}</p>
          </div>
        </section>
      </div>
    </main>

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
    .main {
      padding-top: var(--hqs-space-lg);
      padding-bottom: var(--hqs-space-lg);
    }
    .cols {
      display: grid;
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
      gap: var(--hqs-space-lg);
      align-items: stretch;
    }
    .slip {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-md);
      padding: var(--hqs-space-lg);
    }
    .slip__head {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: var(--hqs-space-micro);
      padding-bottom: var(--hqs-space-md);
      border-bottom: 1px solid var(--hqs-line);
    }
    .slip__hospital {
      font-size: 20px;
      line-height: 28px;
      font-weight: 700;
    }
    .slip__caption {
      font-size: 20px;
      line-height: 28px;
      color: var(--hqs-muted);
    }
    .series {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: var(--hqs-space-xs);
      margin-top: var(--hqs-space-xs);
      font-size: 22px;
      line-height: 30px;
      font-weight: 600;
      color: var(--hqs-text);
    }
    .issued {
      font-size: 24px;
      line-height: 32px;
      font-variant-numeric: tabular-nums;
    }
    .slip__qr {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: var(--hqs-space-xs);
    }
    .scan {
      font-size: 24px;
      line-height: 32px;
      color: var(--hqs-muted);
      text-wrap: pretty;
    }
    .receipt {
      align-self: center;
      height: auto;
      border-radius: var(--hqs-radius);
      white-space: normal;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-md);
    }
    .step {
      align-self: flex-start;
    }
    .one-number {
      font-size: 28px;
      line-height: 36px;
      font-weight: 700;
      letter-spacing: -0.25px;
      color: var(--hqs-text);
      text-wrap: balance;
    }
    .journey {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-lg);
    }
    .subtitle {
      font-size: 24px;
      line-height: 34px;
      font-weight: 700;
    }
    /* The shared journey list is sized for phones; raise it to kiosk reading size. */
    .journey hqs-journey-list {
      --hqs-journey-font: 24px;
    }
    .family {
      margin-top: 12px;
      display: grid;
      gap: 6px;
    }
    .family__title {
      margin: 0;
    }
    .family__tickets {
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .actions {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-sm);
      margin-top: auto;
    }
    .countdown {
      font-size: 24px;
      line-height: 32px;
      text-align: center;
      color: var(--hqs-muted);
      font-variant-numeric: tabular-nums;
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
  /** REQ-62: register the next family member against this ticket. */
  readonly addFamily = output<void>();

  /** The family's numbers once the group has more than one member. */
  protected readonly familyMembers = computed(() => {
    const g = this.ticket().group;
    return g && g.size > 1 ? g.members : null;
  });

  /** Offered for a fresh ticket while the group (if any) has room; never for a number shown again (409). */
  protected readonly canAddFamily = computed(() => {
    const tk = this.ticket();
    const g = tk.group;
    return !tk.existing && !!tk.tracker_token && (!g || g.size < g.max);
  });

  protected readonly seriesBadgeClass = seriesBadgeClass;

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
