import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { EntryResponse, QueueEntryView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { TicketComponent } from '@hqs/ui';
import { environment } from '../../environments/environment';
import { StaffContext } from '../auth/staff-context.service';
import { categoryTone, entryCategoryLabel, patientName, seriesCode, servicePointLabel } from '../queue/labels';
import { QueueFeed } from '../queue/queue-feed.service';
import { StationQueueStore } from '../queue/queue.store';
import { NextStage, StaffCommands } from '../queue/staff-commands.service';
import { HisShellComponent } from '../shell/his-shell.component';

type Column = 'SCREENING' | 'PREPARATION' | 'READY' | 'CALLED' | 'DISPENSED';

const COLUMNS: readonly Column[] = ['SCREENING', 'PREPARATION', 'READY', 'CALLED', 'DISPENSED'];

/**
 * `/pharmacy` (SCR-13): prescriptions as a stage board SCREENING → PREPARATION → READY → called →
 * DISPENSED on station PHM-OP, plus the counter panel (C1–C4) that calls READY entries.
 */
@Component({
  selector: 'app-pharmacy-page',
  imports: [HisShellComponent, TicketComponent],
  providers: [StationQueueStore, QueueFeed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-his-shell [department]="store.stationName() || t('station.type.PHARMACY')">
      <div class="his-titlerow">
        <h1 class="his-title">
          {{ t('staff.pharmacy.title') }}
          <span class="his-title__sub">{{ stationId }} · {{ counterLabel() }}</span>
        </h1>
        <span class="hqs-chip" [class.hqs-chip--amber]="feed.polling()" [class.hqs-chip--neutral]="!feed.polling()" data-testid="conn">
          <span class="conn-dot" [attr.data-state]="feed.state()"></span>
          {{ t('staff.conn.' + feed.state()) }}
        </span>
        <div class="his-actions">
          <button type="button" class="his-btn" (click)="feed.refresh()">{{ t('staff.shell.refresh') }}</button>
        </div>
      </div>

      <section class="hqs-card counter-panel">
        <div class="counters">
          <span class="label">{{ t('staff.pharmacy.counters') }}</span>
          @for (c of counters(); track c.id) {
            <button type="button" class="counter" [attr.aria-pressed]="c.id === counter()" (click)="counter.set(c.id)">
              <span class="counter__label">{{ c.label }}</span>
              <span class="counter__ticket">{{ c.ticket || t('staff.pharmacy.free') }}</span>
            </button>
          }
        </div>
        <div class="now">
          <div class="now__ticket">
            <hqs-ticket [ticket]="current()?.ticket" [caption]="counterLabel()" [size]="56" />
            @if (current(); as e) {
              <div class="now__meta">
                <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">{{ t('staff.status.' + e.status) }}</span>
                <span>{{ t('staff.call.call_count', { n: e.call_count ?? 1, max: maxCalls }) }}</span>
                <span class="hqs-muted">{{ name(e) }}</span>
              </div>
            } @else {
              <span class="hqs-muted">{{ t('staff.pharmacy.ready_hint') }}</span>
            }
          </div>
          <div class="now__actions">
            <button type="button" class="hqs-btn hqs-btn--primary" data-action="call-next" [disabled]="!canCallNext()" (click)="callNext()">
              {{ t('staff.call.next') }}
            </button>
            <button type="button" class="hqs-btn hqs-btn--secondary" [disabled]="!is(current(), 'CALLED')" (click)="recall(current())">
              {{ t('staff.call.recall') }}
            </button>
            <button type="button" class="hqs-btn hqs-btn--secondary" [disabled]="!is(current(), 'CALLED')" (click)="serveStart(current())">
              {{ t('staff.pharmacy.serve_start') }}
            </button>
            <button type="button" class="hqs-btn hqs-btn--primary" [disabled]="!is(current(), 'CALLED', 'SERVING')" (click)="done(current())">
              {{ t('staff.pharmacy.done') }}
            </button>
            <button type="button" class="hqs-btn hqs-btn--secondary" [disabled]="!is(current(), 'CALLED')" (click)="noShow(current())">
              {{ t('staff.call.no_show') }}
            </button>
          </div>
        </div>
      </section>

      <div class="board">
        @for (col of columns; track col) {
          <section class="col" [attr.data-col]="col">
            <h2>
              {{ t('staff.stage.' + col) }}
              <span class="count">{{ col === 'DISPENSED' ? (store.counts().done ?? 0) : cards(col).length }}</span>
            </h2>
            <div class="cards">
              @for (e of cards(col); track e.entry_id) {
                <article class="card" [class.card--mine]="e.service_point?.id === counter()" [attr.data-ticket]="e.ticket">
                  <div class="card__head">
                    <span class="card__ticket">{{ e.ticket }}</span>
                    @if (col !== 'DISPENSED' && e.waiting_min !== null && e.waiting_min !== undefined) {
                      <span class="card__wait">{{ t('staff.grid.minutes', { n: e.waiting_min }) }}</span>
                    }
                  </div>
                  <div class="card__patient">{{ name(e) || '—' }}</div>
                  <span [class]="'cat cat--' + tone(e)" data-testid="category">
                    @if (series(e); as s) {
                      <span class="cat__code">{{ s }}</span>
                    }
                    {{ categoryLabel(e) }}
                  </span>
                  @if (col === 'CALLED' || col === 'DISPENSED') {
                    <div class="card__sp">
                      <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">{{ t('staff.status.' + e.status) }}</span>
                      {{ spLabel(e) }}
                    </div>
                  }
                  @if (nextStage(col); as stage) {
                    <button type="button" class="his-btn his-btn--blue card__action" data-action="stage" [disabled]="commands.busy()" (click)="toStage(e, stage)">
                      {{ t(stage === 'PREPARATION' ? 'staff.pharmacy.to_preparation' : 'staff.pharmacy.to_ready') }}
                    </button>
                  }
                </article>
              } @empty {
                <p class="hqs-muted empty">{{ t('staff.grid.empty') }}</p>
              }
            </div>
            @if (col === 'CALLED' && store.missed().length) {
              <h3>{{ t('staff.pharmacy.missed') }}</h3>
              <div class="cards">
                @for (e of store.missed(); track e.entry_id) {
                  <article class="card card--missed">
                    <div class="card__head">
                      <span class="card__ticket">{{ e.ticket }}</span>
                      <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">{{ t('staff.status.' + e.status) }}</span>
                    </div>
                    <div class="row">
                      <button type="button" class="his-btn his-btn--blue" [disabled]="commands.busy()" (click)="recall(e)">{{ t('staff.call.recall') }}</button>
                      @if (e.status === 'SKIPPED') {
                        <button type="button" class="his-btn" [disabled]="commands.busy()" (click)="noShow(e)">{{ t('staff.call.no_show') }}</button>
                      }
                    </div>
                  </article>
                }
              </div>
            }
          </section>
        }
      </div>
    </app-his-shell>
  `,
  styles: `
    .counter-panel {
      display: grid;
      gap: 12px;
    }
    .counters {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .label {
      font-size: 12px;
      font-weight: 700;
      color: var(--hqs-muted);
      text-transform: uppercase;
      margin-right: 4px;
    }
    .counter {
      display: grid;
      gap: 2px;
      min-width: 110px;
      padding: 8px 12px;
      border-radius: var(--hqs-radius);
      border: 1px solid var(--hqs-line);
      background: var(--hqs-bg);
      text-align: left;
      cursor: pointer;
    }
    .counter[aria-pressed='true'] {
      border-color: var(--hqs-teal);
      background: var(--hqs-teal-soft);
    }
    .counter__label {
      font-size: 12px;
      font-weight: 600;
      color: var(--hqs-muted);
    }
    .counter__ticket {
      font-weight: 700;
      font-size: 16px;
    }
    .now {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .now__ticket {
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }
    .now__meta {
      display: grid;
      gap: 4px;
      font-size: 13px;
      font-weight: 600;
    }
    .now__actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .now__actions .hqs-btn {
      min-height: 40px;
      font-size: 14px;
      padding: 0 14px;
    }
    .board {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px;
      align-items: start;
    }
    .col {
      background: var(--hqs-surface);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius-lg);
      padding: 12px;
      display: grid;
      gap: 10px;
      min-height: 200px;
    }
    h2,
    h3 {
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--hqs-muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .col[data-col='READY'] h2,
    .col[data-col='CALLED'] h2 {
      color: var(--hqs-teal-dark);
    }
    .count {
      background: var(--hqs-bg);
      border: 1px solid var(--hqs-line);
      border-radius: 999px;
      padding: 0 8px;
      font-size: 12px;
    }
    .cards {
      display: grid;
      gap: 8px;
    }
    .card {
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      padding: 10px;
      display: grid;
      gap: 6px;
      background: var(--hqs-bg);
    }
    .card--mine {
      border-color: var(--hqs-teal);
      background: var(--hqs-teal-soft);
    }
    .card--missed {
      background: var(--hqs-warning-bg);
    }
    .card__head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
    }
    .card__ticket {
      font-weight: 700;
      font-size: 18px;
      font-variant-numeric: tabular-nums;
    }
    .card__wait {
      font-style: italic;
      font-size: 12px;
      color: var(--hqs-muted);
    }
    .card__patient {
      font-size: 13px;
      font-weight: 600;
    }
    .card__sp {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
    }
    .card__action {
      justify-self: stretch;
    }
    .row {
      display: flex;
      gap: 6px;
    }
    .empty {
      font-size: 13px;
      text-align: center;
      padding: 12px 0;
    }
    @media (max-width: 1100px) {
      .board {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `,
})
export class PharmacyPage {
  protected readonly feed = inject(QueueFeed);
  protected readonly store = inject(StationQueueStore);
  protected readonly commands = inject(StaffCommands);
  private readonly context = inject(StaffContext);
  protected readonly t = inject(I18nService).t;

  protected readonly stationId = environment.pharmacyStation;
  protected readonly maxCalls = environment.maxCalls;
  protected readonly columns = COLUMNS;

  protected readonly counter = signal(this.initialCounter());
  protected readonly current = computed(() => this.store.currentAt(this.counter()));
  protected readonly canCallNext = computed(
    () => this.store.loaded() && !this.commands.busy() && !this.current(),
  );
  protected readonly counters = computed(() =>
    (environment.servicePoints[this.stationId] ?? []).map((id) => {
      const entry = this.store.currentAt(id);
      const known = this.store.entries().find((e) => e.service_point?.id === id);
      return {
        id,
        label: servicePointLabel(entry?.service_point ?? known?.service_point, id),
        ticket: entry?.ticket ?? '',
      };
    }),
  );
  protected readonly counterLabel = computed(
    () => this.counters().find((c) => c.id === this.counter())?.label ?? this.counter(),
  );

  constructor() {
    this.feed.start(this.stationId);
    effect(() => {
      const counter = this.counter();
      untracked(() => this.context.setLocation(counter));
    });
  }

  protected cards(col: Column): QueueEntryView[] {
    switch (col) {
      case 'CALLED':
        return this.store.active();
      case 'DISPENSED':
        return this.store.recentDone();
      default:
        return this.store
          .entries()
          .filter((e) => e.status === 'WAITING' && (e.pharmacy_stage ?? 'SCREENING') === col);
    }
  }

  protected nextStage(col: Column): NextStage | null {
    if (col === 'SCREENING') return 'PREPARATION';
    if (col === 'PREPARATION') return 'READY';
    return null;
  }

  protected name(e: QueueEntryView): string {
    return patientName(e);
  }

  protected spLabel(e: QueueEntryView): string {
    return servicePointLabel(e.service_point);
  }

  protected series(e: QueueEntryView): string {
    return seriesCode(e);
  }

  protected tone(e: QueueEntryView): string {
    return categoryTone(e);
  }

  protected categoryLabel(e: QueueEntryView): string {
    return entryCategoryLabel(this.t, e);
  }

  protected is(entry: QueueEntryView | null, ...statuses: string[]): boolean {
    return !!entry && !this.commands.busy() && statuses.includes(entry.status);
  }

  protected async toStage(entry: QueueEntryView, stage: NextStage): Promise<void> {
    this.fold(await this.commands.pharmacyStage(entry, stage));
  }

  protected async callNext(): Promise<void> {
    this.fold(await this.commands.callNext(this.counter()));
  }

  protected async recall(entry: QueueEntryView | null): Promise<void> {
    if (entry) this.fold(await this.commands.recall(entry));
  }

  protected async serveStart(entry: QueueEntryView | null): Promise<void> {
    if (entry) this.fold(await this.commands.serveStart(entry));
  }

  protected async done(entry: QueueEntryView | null): Promise<void> {
    if (entry) this.fold(await this.commands.serveComplete(entry));
  }

  protected async noShow(entry: QueueEntryView | null): Promise<void> {
    if (entry) this.fold(await this.commands.noShow(entry));
  }

  private fold(res: EntryResponse | null | undefined): void {
    if (res?.entry) this.store.upsert(res.entry);
    if (res !== undefined) this.feed.scheduleRefresh();
  }

  /** The acting location when it is one of the pharmacy counters, else counter 1. */
  private initialCounter(): string {
    const counters = environment.servicePoints[environment.pharmacyStation] ?? [];
    const location = this.context.actingLocation();
    return counters.includes(location) ? location : counters[0] ?? location;
  }
}
