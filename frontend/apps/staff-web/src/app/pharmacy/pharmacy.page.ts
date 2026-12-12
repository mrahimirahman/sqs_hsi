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
import { categoryTone, entryCategoryLabel, patientName, seriesCode, seriesTone, servicePointLabel } from '../queue/labels';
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
      <div class="his-titlerow" hcTitle>
        <h1 class="his-title">
          {{ t('staff.pharmacy.title') }}
          <span class="his-title__sub">{{ stationId }} · {{ counterLabel() }}</span>
        </h1>
        <span class="hqs-live conn" [class.hqs-live--limited]="feed.polling()" [attr.data-state]="feed.state()" data-testid="conn">
          {{ t('staff.conn.' + feed.state()) }}
        </span>
        <div class="his-actions">
          <button type="button" class="hqs-btn hqs-btn--ghost" (click)="feed.refresh()">
            <span class="hqs-icon" aria-hidden="true">refresh</span>
            <span>{{ t('staff.shell.refresh') }}</span>
          </button>
        </div>
      </div>

      <section class="hc-panel">
        <div class="hc-panel__bar">{{ t('staff.pharmacy.counters') }}</div>
        <div class="hc-panel__body">
          <div class="counters">
            @for (c of counters(); track c.id) {
              <button type="button" class="counter" [attr.aria-pressed]="c.id === counter()" (click)="counter.set(c.id)">
                <span class="counter__label">{{ c.label }}</span>
                <span class="counter__ticket hqs-number" [class.is-free]="!c.ticket">{{ c.ticket || t('staff.pharmacy.free') }}</span>
              </button>
            }
          </div>
          <div class="now">
            <div class="now__ticket">
              <hqs-ticket [ticket]="current()?.ticket" [caption]="counterLabel()" [size]="40" />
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
              <button type="button" class="hqs-btn" [class.hqs-btn--primary]="!current()" [class.his-btn--neutral]="!!current()"
                data-action="call-next" [disabled]="!canCallNext()" (click)="callNext()">
                <span class="hqs-icon" aria-hidden="true">notifications_active</span>
                <span>{{ t('staff.call.next') }}</span>
              </button>
              <button type="button" class="hqs-btn his-btn--neutral" [disabled]="!is(current(), 'CALLED')" (click)="recall(current())">
                {{ t('staff.call.recall') }}
              </button>
              <button type="button" class="hqs-btn hqs-btn--secondary" [disabled]="!is(current(), 'CALLED')" (click)="serveStart(current())">
                {{ t('staff.pharmacy.serve_start') }}
              </button>
              <button type="button" class="hqs-btn" [class.hqs-btn--primary]="!!current()" [class.hqs-btn--secondary]="!current()"
                [disabled]="!is(current(), 'CALLED', 'SERVING')" (click)="done(current())">
                {{ t('staff.pharmacy.done') }}
              </button>
              <button type="button" class="hqs-btn hqs-btn--danger" [disabled]="!is(current(), 'CALLED')" (click)="noShow(current())">
                {{ t('staff.call.no_show') }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div class="board">
        @for (col of columns; track col) {
          <section class="hc-panel col" [attr.data-col]="col">
            <h2 class="hc-panel__bar">
              {{ t('staff.stage.' + col) }}
              <span class="count">{{ col === 'DISPENSED' ? (store.counts().done ?? 0) : cards(col).length }}</span>
            </h2>
            <div class="cards">
              @for (e of cards(col); track e.entry_id) {
                <article class="card" [class.card--called]="col === 'CALLED'" [class.card--mine]="e.service_point?.id === counter()" [attr.data-ticket]="e.ticket">
                  <div class="card__head">
                    <span class="card__ticket hqs-number">{{ e.ticket }}</span>
                    @if (col !== 'DISPENSED' && e.waiting_min !== null && e.waiting_min !== undefined) {
                      <span class="card__wait">{{ t('staff.grid.minutes', { n: e.waiting_min }) }}</span>
                    }
                  </div>
                  <div class="card__patient">{{ name(e) || '—' }}</div>
                  <span [class]="'cat cat--' + tone(e)" data-testid="category">
                    @if (series(e); as s) {
                      <span [class]="'cat__code hqs-series hqs-series--solid hqs-series--' + seriesTone(s)">{{ s }}</span>
                    }
                    {{ categoryLabel(e) }}
                  </span>
                  @if (col === 'READY') {
                    <span class="card__ready">
                      <span class="hqs-icon" aria-hidden="true">check_circle</span>
                      <span>{{ t('staff.pharmacy.ready_to_call') }}</span>
                    </span>
                  }
                  @if (col === 'CALLED' || col === 'DISPENSED') {
                    <div class="card__sp">
                      <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">{{ t('staff.status.' + e.status) }}</span>
                      {{ spLabel(e) }}
                    </div>
                  }
                  @if (nextStage(col); as stage) {
                    <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--block" data-action="stage" [disabled]="commands.busy()" (click)="toStage(e, stage)">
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
                      <span class="card__ticket hqs-number">{{ e.ticket }}</span>
                      <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">{{ t('staff.status.' + e.status) }}</span>
                    </div>
                    <div class="row his-compact">
                      <button type="button" class="hqs-btn hqs-btn--secondary" [disabled]="commands.busy()" (click)="recall(e)">{{ t('staff.call.recall') }}</button>
                      @if (e.status === 'SKIPPED') {
                        <button type="button" class="hqs-btn hqs-btn--danger" [disabled]="commands.busy()" (click)="noShow(e)">{{ t('staff.call.no_show') }}</button>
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
    .counters,
    .now,
    .now__ticket,
    .now__actions,
    .card__head,
    .card__sp,
    .card__ready,
    .row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .counters {
      gap: 8px;
    }
    .now {
      justify-content: space-between;
      gap: 12px;
      padding-top: 10px;
      border-top: 1px solid #d0d4dc;
    }
    .now__ticket {
      gap: 12px;
    }
    .counter {
      display: grid;
      min-width: 120px;
      padding: 4px 10px;
      border: 1px solid #ccc;
      border-radius: 6px;
      background: #fff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
      text-align: left;
      cursor: pointer;
    }
    .counter[aria-pressed='true'] {
      border: 2px solid #4a7bd8;
      background: #e4e8f3;
    }
    .counter:focus-visible {
      outline: 2px solid #1d4fb8;
      outline-offset: 2px;
    }
    .counter__label {
      font-size: 12px;
      font-weight: 700;
      color: #555;
    }
    .counter__ticket {
      font-size: 18px;
    }
    .is-free {
      color: #888;
    }
    .now__meta {
      display: grid;
      gap: 4px;
      font-weight: 700;
    }
    .board {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 10px;
      align-items: start;
    }
    .col {
      min-height: 200px;
    }
    h2 {
      justify-content: space-between;
    }
    .count {
      min-width: 28px;
      padding: 0 6px;
      border-radius: 4px;
      background: #d6d6d6;
      color: #222;
      text-align: center;
    }
    [data-col='READY'] .count {
      background: #c9e7b5;
    }
    [data-col='CALLED'] .count {
      background: #b9b9f2;
    }
    .cards,
    .card {
      display: grid;
      gap: 6px;
    }
    .cards {
      padding: 8px;
    }
    h3 {
      margin: 0;
      padding: 4px 8px;
      border-top: 1px solid #d0d4dc;
      background: #f2c38b;
      font-size: 13px;
    }
    .card {
      padding: 8px;
      border: 1px solid #d0d4dc;
      border-radius: 4px;
      background: #fff;
    }
    .card:nth-child(even) {
      background: #e4e8f3;
    }
    .card--called {
      border-color: #4a7bd8;
    }
    .card--mine {
      box-shadow: inset 4px 0 0 #4a7bd8;
    }
    .card--missed {
      background: #fdf4e7;
    }
    .card__head {
      justify-content: space-between;
    }
    .card__ticket {
      font-size: 16px;
    }
    .card__wait {
      font-size: 12px;
      color: #444;
    }
    .card__patient {
      color: #2c3fd1;
      font-weight: 600;
      text-transform: uppercase;
    }
    .card__sp,
    .card__ready {
      font-size: 13px;
      font-weight: 700;
    }
    .card__ready {
      color: #2f6b16;
    }
    .empty {
      font-size: 13px;
      text-align: center;
    }
    @media (max-width: 1100px) {
      .board {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 600px) {
      .board {
        grid-template-columns: 1fr;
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

  protected seriesTone(code: string): string {
    return seriesTone(code);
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
