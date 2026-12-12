import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ApiError, EntryResponse, LabApi, LabBoard, LabCard, LabInfo, QueueEntryView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { TicketComponent, ToastService } from '@hqs/ui';
import { environment } from '../../environments/environment';
import { StaffContext } from '../auth/staff-context.service';
import { categoryTone, entryCategoryLabel, patientName, servicePointLabel } from '../queue/labels';
import { problemMessage } from '../queue/problem-message';
import { QueueFeed } from '../queue/queue-feed.service';
import { StationQueueStore } from '../queue/queue.store';
import { StaffCommands } from '../queue/staff-commands.service';
import { HisShellComponent } from '../shell/his-shell.component';

export type LabColumn = 'WAITING' | 'CALLED' | 'COLLECTED' | 'RESULT_READY';

const COLUMNS: readonly LabColumn[] = ['WAITING', 'CALLED', 'COLLECTED', 'RESULT_READY'];

/** A card on the board: a queue entry (waiting, called) or a patient whose sample was taken. */
interface BoardCard {
  key: string;
  ticket: string;
  name: string;
  lab: LabInfo | null;
  entry: QueueEntryView | null;
}

/**
 * `/lab` (V16): the blood-lab console on station LAB-01 in the HIS@KKM chrome. Counters (sample collection booths)
 * call like any station (API-S03..S06); "Sampel diambil" (API-S28) completes the draw. The board (API-S27) adds the
 * test names, fasting and the Diambil / Keputusan sedia columns; it reloads with every queue view and on EV-19.
 */
@Component({
  selector: 'app-lab-page',
  imports: [HisShellComponent, TicketComponent],
  providers: [StationQueueStore, QueueFeed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-his-shell [department]="store.stationName() || t('station.type.LAB')">
      <div class="his-titlerow" hcTitle>
        <h1 class="his-title">
          {{ t('staff.lab.title') }}
          <span class="his-title__sub">{{ stationId }} · {{ counterLabel() }}</span>
        </h1>
        <span class="hqs-live conn" [class.hqs-live--limited]="feed.polling()" [attr.data-state]="feed.state()" data-testid="conn">
          {{ t('staff.conn.' + feed.state()) }}
        </span>
        <div class="his-actions">
          <button type="button" class="hqs-btn hqs-btn--ghost" (click)="reload()">
            <span class="hqs-icon" aria-hidden="true">refresh</span>
            <span>{{ t('staff.shell.refresh') }}</span>
          </button>
        </div>
      </div>

      <section class="hc-panel">
        <div class="hc-panel__bar">{{ t('staff.lab.counters') }}</div>
        <div class="hc-panel__body">
          <div class="counters">
            @for (c of counters(); track c.id) {
              <button type="button" class="counter" [attr.aria-pressed]="c.id === counter()" (click)="counter.set(c.id)">
                <span class="counter__label">{{ c.label }}</span>
                <span class="counter__ticket hqs-number" [class.is-free]="!c.ticket">{{ c.ticket || t('staff.lab.free') }}</span>
              </button>
            }
          </div>
          <div class="now">
            <div class="now__ticket">
              <hqs-ticket [ticket]="current()?.ticket" [caption]="counterLabel()" [size]="40" />
              @if (current(); as e) {
                <div class="now__meta" data-testid="current">
                  <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">{{ t('staff.status.' + e.status) }}</span>
                  <span>{{ t('staff.call.call_count', { n: e.call_count ?? 1, max: maxCalls }) }}</span>
                  <span class="hqs-muted">{{ name(e) }}</span>
                  @if (labOf(e); as lab) {
                    <ul class="tests" data-testid="current-tests" [attr.aria-label]="t('staff.lab.tests')">
                      @for (test of lab.tests; track test) {
                        <li>{{ test }}</li>
                      } @empty {
                        <li class="hqs-muted">{{ t('staff.lab.no_tests') }}</li>
                      }
                    </ul>
                  }
                </div>
              } @else {
                <span class="hqs-muted">{{ t('staff.lab.hint') }}</span>
              }
            </div>
            <div class="now__actions">
              <button type="button" class="hqs-btn" [class.hqs-btn--primary]="!current()" [class.his-btn--neutral]="!!current()"
                data-action="call-next" [disabled]="!canCallNext()" (click)="callNext()">
                <span class="hqs-icon" aria-hidden="true">notifications_active</span>
                <span>{{ t('staff.call.next') }}</span>
              </button>
              <button type="button" class="hqs-btn his-btn--neutral" data-action="recall" [disabled]="!is(current(), 'CALLED')" (click)="recall(current())">
                {{ t('staff.call.recall') }}
              </button>
              <button type="button" class="hqs-btn hqs-btn--secondary" data-action="skip" [disabled]="!is(current(), 'CALLED')" (click)="skip(current())">
                {{ t('staff.call.skip') }}
              </button>
              <button type="button" class="hqs-btn" [class.hqs-btn--primary]="!!current()" [class.hqs-btn--secondary]="!current()"
                data-action="collected" [disabled]="!is(current(), 'CALLED', 'SERVING')" (click)="collected(current())">
                <span class="hqs-icon" aria-hidden="true">bloodtype</span>
                <span>{{ t('staff.lab.collected') }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <div class="board">
        @for (col of columns; track col) {
          <section class="hc-panel col" [attr.data-col]="col">
            <h2 class="hc-panel__bar">
              {{ t('staff.lab.col.' + col) }}
              <span class="count">{{ cards(col).length }}</span>
            </h2>
            <div class="cards">
              @for (c of cards(col); track c.key) {
                <article class="card" [class.card--called]="col === 'CALLED'" [class.card--mine]="c.entry?.service_point?.id === counter()" [attr.data-ticket]="c.ticket">
                  <div class="card__head">
                    <span class="card__ticket hqs-number">{{ c.ticket }}</span>
                    @if (col === 'WAITING' && c.entry?.waiting_min !== null && c.entry?.waiting_min !== undefined) {
                      <span class="card__wait">{{ t('staff.grid.minutes', { n: c.entry?.waiting_min }) }}</span>
                    }
                    @if (col === 'CALLED' && c.entry) {
                      <span class="card__sp">{{ spLabel(c.entry) }}</span>
                    }
                  </div>
                  <div class="card__patient">{{ c.name || '—' }}</div>
                  @if (c.entry && c.entry.category && c.entry.category !== 'STANDARD') {
                    <span [class]="'cat cat--' + tone(c.entry)" data-testid="category">{{ categoryLabel(c.entry) }}</span>
                  }
                  @if (c.lab; as lab) {
                    <div class="flags">
                      @if (lab.fasting) {
                        <span class="hqs-chip hqs-chip--amber" data-testid="fasting">
                          {{ lab.fasting_priority && fastingUntil() ? t('staff.lab.fasting_priority', { time: fastingUntil() }) : t('staff.lab.fasting') }}
                        </span>
                      }
                      @if (lab.priority === 'URGENT') {
                        <span class="hqs-chip hqs-chip--danger">{{ t('staff.lab.urgent') }}</span>
                      }
                      @if (lab.wait_for_result && col !== 'RESULT_READY') {
                        <span class="hqs-chip">{{ t('staff.lab.wait_result') }}</span>
                      }
                    </div>
                    <div class="card__tests" data-testid="tests">{{ lab.tests.join(', ') || t('staff.lab.no_tests') }}</div>
                    @if (col === 'COLLECTED' && lab.collected_at) {
                      <div class="card__time">{{ t('staff.lab.collected_at', { time: time(lab.collected_at) }) }}</div>
                    }
                    @if (col === 'RESULT_READY' && lab.result_ready_at) {
                      <div class="card__time">{{ t('staff.lab.ready_at', { time: time(lab.result_ready_at) }) }}</div>
                    }
                  }
                </article>
              } @empty {
                <p class="hqs-muted empty">{{ t('staff.grid.empty') }}</p>
              }
            </div>
            @if (col === 'CALLED' && store.missed().length) {
              <h3>{{ t('staff.lab.missed') }}</h3>
              <div class="cards">
                @for (e of store.missed(); track e.entry_id) {
                  <article class="card card--missed" [attr.data-ticket]="e.ticket">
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
    .flags,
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
    .tests {
      margin: 0;
      padding-left: 18px;
      font-weight: 400;
    }
    .board {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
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
    [data-col='CALLED'] .count {
      background: #b9b9f2;
    }
    [data-col='RESULT_READY'] .count {
      background: #c9e7b5;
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
    .card__wait,
    .card__time {
      font-size: 12px;
      color: #444;
    }
    .card__sp {
      font-size: 13px;
      font-weight: 700;
    }
    .card__patient {
      color: #2c3fd1;
      font-weight: 600;
      text-transform: uppercase;
    }
    .card__tests {
      font-size: 13px;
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
export class LabPage {
  protected readonly feed = inject(QueueFeed);
  protected readonly store = inject(StationQueueStore);
  protected readonly commands = inject(StaffCommands);
  private readonly labApi = inject(LabApi);
  private readonly toast = inject(ToastService);
  private readonly context = inject(StaffContext);
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  protected readonly stationId = environment.labStation;
  protected readonly maxCalls = environment.maxCalls;
  protected readonly columns = COLUMNS;

  /** The latest API-S27 board: lab details per entry and the collected / result-ready columns. */
  protected readonly board = signal<LabBoard | null>(null);
  protected readonly fastingUntil = computed(() => this.board()?.fasting_priority_until ?? '');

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

  /** Lab details by entry id, from the board's waiting, called and missed lists. */
  private readonly labByEntry = computed(() => {
    const map = new Map<string, LabInfo>();
    const b = this.board();
    for (const row of [...(b?.waiting ?? []), ...(b?.called ?? []), ...(b?.missed ?? [])]) {
      map.set(row.entry.entry_id, row.lab);
    }
    return map;
  });

  private boardTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.feed.start(this.stationId);
    effect(() => {
      const counter = this.counter();
      untracked(() => this.context.setLocation(counter));
    });
    // every queue view from the server (load, refresh, polling) brings the board along
    effect(() => {
      const version = this.store.viewVersion();
      if (version > 0) untracked(() => void this.loadBoard());
    });
    const sub = this.feed.events$.subscribe((event) => {
      if (event.type === 'lab.stage_changed') this.scheduleBoard();
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      clearTimeout(this.boardTimer);
    });
  }

  protected cards(col: LabColumn): BoardCard[] {
    switch (col) {
      case 'WAITING':
        return this.store.entries().filter((e) => e.status === 'WAITING').map((e) => this.entryCard(e));
      case 'CALLED':
        return this.store.active().map((e) => this.entryCard(e));
      case 'COLLECTED':
        return (this.board()?.collected ?? []).map((c, i) => this.labCard(c, i));
      case 'RESULT_READY':
        return (this.board()?.result_ready ?? []).map((c, i) => this.labCard(c, i));
    }
  }

  protected labOf(entry: QueueEntryView): LabInfo | null {
    return this.labByEntry().get(entry.entry_id) ?? null;
  }

  protected name(e: QueueEntryView): string {
    return patientName(e);
  }

  protected spLabel(e: QueueEntryView): string {
    return servicePointLabel(e.service_point);
  }

  protected tone(e: QueueEntryView): string {
    return categoryTone(e);
  }

  protected categoryLabel(e: QueueEntryView): string {
    return entryCategoryLabel(this.t, e);
  }

  protected time(iso: string): string {
    return this.i18n.formatTime(iso);
  }

  protected is(entry: QueueEntryView | null, ...statuses: string[]): boolean {
    return !!entry && !this.commands.busy() && statuses.includes(entry.status);
  }

  protected reload(): void {
    void this.feed.refresh();
  }

  protected async callNext(): Promise<void> {
    this.fold(await this.commands.callNext(this.counter()));
  }

  protected async recall(entry: QueueEntryView | null): Promise<void> {
    if (entry) this.fold(await this.commands.recall(entry));
  }

  protected async skip(entry: QueueEntryView | null): Promise<void> {
    if (entry) this.fold(await this.commands.skip(entry));
  }

  protected async noShow(entry: QueueEntryView | null): Promise<void> {
    if (entry) this.fold(await this.commands.noShow(entry));
  }

  /** API-S28 "Sampel diambil": the draw is done; the journey moves on (or waits for the result). */
  protected async collected(entry: QueueEntryView | null): Promise<void> {
    if (!entry || this.commands.busy()) return;
    this.commands.busy.set(true);
    try {
      const res = await this.labApi.collected(entry.entry_id);
      const next = res.next_step?.station?.name;
      this.toast.show(
        next
          ? this.t('staff.lab.collected_next_toast', { ticket: res.entry.ticket, station: next })
          : this.t('staff.lab.collected_toast', { ticket: res.entry.ticket }),
      );
      this.store.upsert(res.entry);
      this.feed.scheduleRefresh();
    } catch (err) {
      this.toast.show(problemMessage(ApiError.from(err), this.t), 5000);
    } finally {
      this.commands.busy.set(false);
    }
  }

  private entryCard(e: QueueEntryView): BoardCard {
    return { key: e.entry_id, ticket: e.ticket, name: patientName(e), lab: this.labOf(e), entry: e };
  }

  private labCard(c: LabCard, i: number): BoardCard {
    const name = c.patient?.name || c.patient?.masked_name || '';
    return { key: c.visit_id ?? `${c.ticket}-${i}`, ticket: c.ticket ?? '—', name, lab: c.lab, entry: null };
  }

  private fold(res: EntryResponse | null | undefined): void {
    if (res?.entry) this.store.upsert(res.entry);
    if (res !== undefined) this.feed.scheduleRefresh();
  }

  private scheduleBoard(): void {
    clearTimeout(this.boardTimer);
    this.boardTimer = setTimeout(() => void this.loadBoard(), 250);
  }

  private async loadBoard(): Promise<void> {
    try {
      this.board.set(await this.labApi.board(this.stationId));
    } catch {
      // the queue view still works; the lab details come back with the next view
    }
  }

  /** The acting location when it is one of the lab counters, else counter 1. */
  private initialCounter(): string {
    const counters = environment.servicePoints[environment.labStation] ?? [];
    const location = this.context.actingLocation();
    return counters.includes(location) ? location : counters[0] ?? location;
  }
}
