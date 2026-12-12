import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { EntryResponse, QueueEntryView, StaffApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { environment } from '../../environments/environment';
import { StaffContext } from '../auth/staff-context.service';
import { servicePointLabel } from '../queue/labels';
import { QueueConfig } from '../settings/queue-config.service';
import { QueueFeed } from '../queue/queue-feed.service';
import { StationQueueStore } from '../queue/queue.store';
import { StaffCommands } from '../queue/staff-commands.service';
import { HisShellComponent } from '../shell/his-shell.component';
import { NowServingComponent } from './now-serving.component';
import { QueueGridComponent } from './queue-grid.component';
import { CapacityAlertBannerComponent } from './capacity-alert-banner.component';

type GridFilter = 'all' | 'waiting' | 'called' | 'missed' | 'arrived';

/**
 * `/call/:stationId/:servicePointId` (SCR-11). Left: now serving + commands + counts. Right: the
 * queue grid. Live from the staff stream, polling every 5 s while it is down.
 */
@Component({
  selector: 'app-call-panel-page',
  imports: [FormsModule, HisShellComponent, CapacityAlertBannerComponent, NowServingComponent, QueueGridComponent],
  providers: [StationQueueStore, QueueFeed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
    <app-his-shell [department]="store.stationName()">
      <div class="his-titlerow" hcTitle>
        <h1 class="his-title">
          {{ t('staff.call.title') }}
          <span class="his-title__sub">{{ stationId() }} · {{ servicePointLabel() }}</span>
        </h1>
        <span class="hqs-live conn" [class.hqs-live--limited]="feed.polling()" [attr.data-state]="feed.state()"
          [title]="feed.polling() ? t('staff.conn.polling.hint', { s: pollSeconds }) : ''" data-testid="conn">
          {{ t('staff.conn.' + feed.state()) }}
        </span>
        <div class="his-actions">
          <button type="button" class="hqs-btn hqs-btn--ghost" (click)="feed.refresh()">
            <span class="hqs-icon" aria-hidden="true">refresh</span>
            <span>{{ t('staff.shell.refresh') }}</span>
          </button>
          <button type="button" class="hqs-btn hqs-btn--ghost" (click)="transferSoon()">
            <span class="hqs-icon" aria-hidden="true">swap_horiz</span>
            <span>{{ t('staff.call.transfer') }}</span>
          </button>
        </div>
      </div>

      <app-capacity-alert-banner [stationId]="stationId()" />

      <form class="his-strip" (ngSubmit)="go()">
        <label>
          <span>{{ t('staff.call.station') }} <b class="req">*</b></span>
          <input class="his-input" name="station" list="cp-stations" [ngModel]="stationInput()" (ngModelChange)="stationInput.set($event)" required />
          <datalist id="cp-stations">
            @for (id of stations(); track id) {
              <option [value]="id"></option>
            }
          </datalist>
        </label>
        <label>
          <span>{{ t('staff.call.service_point') }} <b class="req">*</b></span>
          <input class="his-input" name="sp" list="cp-sps" [ngModel]="spInput()" (ngModelChange)="spInput.set($event)" required />
          <datalist id="cp-sps">
            @for (id of servicePoints(); track id) {
              <option [value]="id"></option>
            }
          </datalist>
        </label>
        <button type="submit" class="hqs-btn hqs-btn--primary">
          <span class="hqs-icon" aria-hidden="true">arrow_forward</span>
          <span>{{ t('staff.call.go') }}</span>
        </button>
        @if (spSeries().length) {
          <span class="hqs-chip hqs-chip--neutral strip-chip" data-testid="sp-series">
            {{ t('staff.call.series_only', { codes: spSeries().join(', ') }) }}
          </span>
        }
        @if (stationNote(); as note) {
          <span class="hqs-chip hqs-chip--amber strip-chip">{{ note }}</span>
        }
      </form>

      <app-now-serving
        [entry]="current()"
        [servicePointLabel]="servicePointLabel()"
        [busy]="commands.busy()"
        [canCallNext]="canCallNext()"
        [paused]="paused()"
        [pausedAt]="spState()?.paused_at ?? null"
        [pauseReason]="spState()?.pause_reason ?? null"
        [nextEntry]="nextEntry()"
        [previewLoaded]="previewLoaded()"
        (callNext)="callNext()"
        (togglePause)="togglePause()"
        (recall)="recall()"
        (skip)="skip()"
        (noShow)="noShow()"
        (serveStart)="serveStart()"
        (done)="done()"
        (removeCategory)="removeCategory()"
      />

      <div class="hc-counts" data-testid="counts">
        @for (c of countKeys; track c) {
          <div class="hc-count" [attr.data-count]="c">
            <span class="hc-count__label">{{ t('staff.counts.' + c) }}</span>
            <span class="hc-count__value">{{ store.counts()[c] ?? 0 }}</span>
          </div>
        }
        @if (expectedWait(); as ew) {
          <div class="hc-count" data-count="expected" data-testid="expected-wait" [attr.data-source]="ew.source"
            [title]="t('staff.expected_wait.hint', { n: ew.ahead, source: t('staff.expected_wait.source.' + (ew.source ?? 'live')) })">
            <span class="hc-count__label">{{ t('staff.expected_wait.label') }}</span>
            <span class="hc-count__value">{{ ew.text }}</span>
          </div>
        }
      </div>
      @if (store.error(); as err) {
        <p class="hqs-note hqs-note--danger">{{ err.problem.detail || err.problem.title }}</p>
      }

      <section class="hc-panel" aria-labelledby="cp-grid-title">
        <h2 id="cp-grid-title" class="hc-panel__bar">{{ t('staff.grid.title') }}</h2>
        <div class="his-gridbar">
          <span class="his-gridbar__show">{{ t('staff.grid.show') }}</span>
          @for (f of filters; track f) {
            <button type="button" class="his-filter" [attr.data-filter]="f" [attr.data-testid]="'filter-' + f" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">
              {{ t('staff.grid.filter.' + f) }}
            </button>
          }
          <span class="his-gridbar__total">{{ t('staff.grid.total', { n: filtered().length }) }}</span>
        </div>
        <app-queue-grid
          [entries]="filtered()"
          [servicePointId]="servicePointId()"
          [busy]="commands.busy()"
          (recall)="recall($event)"
          (noShow)="noShow($event)"
        />
      </section>
      <p class="hqs-muted shortcuts" data-testid="shortcuts">
        <span class="hqs-icon" aria-hidden="true">keyboard</span>
        <span>{{ t('staff.call.shortcuts') }}</span>
      </p>
    </app-his-shell>
  `,
  styles: `
    .strip-chip {
      align-self: center;
    }
    .shortcuts {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-xs);
      font-size: 13px;
    }
  `,
})
export class CallPanelPage {
  protected readonly feed = inject(QueueFeed);
  protected readonly store = inject(StationQueueStore);
  protected readonly commands = inject(StaffCommands);
  protected readonly context = inject(StaffContext);
  private readonly config = inject(QueueConfig);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly api = inject(StaffApi);
  protected readonly t = inject(I18nService).t;

  readonly stationId = input.required<string>();
  readonly servicePointId = input.required<string>();

  protected readonly pollSeconds = Math.round(environment.pollIntervalMs / 1000);
  protected readonly countKeys = ['waiting', 'called', 'done', 'no_show', 'priority'] as const;
  protected readonly filters: readonly GridFilter[] = ['all', 'waiting', 'called', 'missed', 'arrived'];
  protected readonly filter = signal<GridFilter>('all');
  protected readonly stationInput = signal('');
  protected readonly spInput = signal('');

  protected readonly current = computed(() => this.store.currentAt(this.servicePointId()));
  /** Expected wait of the last person in the queue (spec/02 §7.1), "~30–40 min"; rooms on break do not count. */
  protected readonly expectedWait = computed(() => {
    const ew = this.store.station()?.expected_wait;
    if (!ew) return null;
    const range = ew.range;
    const text =
      range && range.high > range.low
        ? this.t('staff.expected_wait.range', { low: range.low, high: range.high })
        : this.t('staff.expected_wait.single', { n: range?.low ?? ew.estimate_min });
    return { text, ahead: ew.ahead, source: ew.source ?? null };
  });
  /** This room's state (API-S25 / API-S23..S24 / EV-15..16): on break or not. */
  protected readonly spState = computed(() => this.store.servicePoints()[this.servicePointId()] ?? null);
  protected readonly paused = computed(() => !!this.spState()?.paused);
  /** API-S25: who call-next would pick now, from the server's own selector. */
  protected readonly nextEntry = signal<QueueEntryView | null>(null);
  protected readonly previewLoaded = signal(false);
  protected readonly canCallNext = computed(
    () => this.store.loaded() && !this.commands.busy() && !this.current() && !this.paused(),
  );
  private previewSeq = 0;
  /**
   * The room's label ("Room 3"): from the patient at the door, else the room's own state (API-S25 preview,
   * pause/resume, EV-15/16), else any row seen there. Only the id when none of them names it.
   */
  protected readonly servicePointLabel = computed(() => {
    const id = this.servicePointId();
    const state = this.spState();
    const known = this.store.entries().find((e) => e.service_point?.id === id && !!e.service_point?.label);
    return servicePointLabel(
      this.current()?.service_point ?? (state?.label ? state : null) ?? known?.service_point,
      id,
    );
  });
  protected readonly stations = computed(() => this.context.knownStations(this.stationId()));
  protected readonly servicePoints = computed(() => {
    const station = this.stationInput() || this.stationId();
    const seen = new Set(environment.servicePoints[station] ?? []);
    for (const e of this.store.entries()) if (e.service_point?.id) seen.add(e.service_point.id);
    return [...seen];
  });
  /** Series this room calls (empty = any), from the settings snapshot when the user may read it. */
  protected readonly spSeries = computed(() =>
    this.context.canReadConfig() ? this.config.servicePointSeries(this.stationId(), this.servicePointId()) : [],
  );
  protected readonly filtered = computed(() => {
    const entries = this.store.entries();
    switch (this.filter()) {
      case 'waiting':
        return entries.filter((e) => e.status === 'WAITING');
      case 'called':
        return entries.filter((e) => e.status === 'CALLED' || e.status === 'SERVING');
      case 'missed':
        return entries.filter((e) => e.status === 'SKIPPED' || e.status === 'NO_SHOW');
      case 'arrived':
        return entries.filter((e) => !!e.arrived_at);
      default:
        return entries;
    }
  });
  protected readonly stationNote = computed(() => {
    const station = this.store.station();
    if (!station) return '';
    if (station.status && station.status !== 'OPEN') {
      return this.t('staff.call.station_closed', { status: this.t(`staff.reason.STATION_${station.status}`) });
    }
    return station.virtual_hold ? this.t('staff.call.virtual_hold') : '';
  });

  constructor() {
    if (this.context.canReadConfig()) void this.config.ensure();
    effect(() => {
      const id = this.stationId();
      this.stationInput.set(id);
      this.feed.start(id);
    });
    effect(() => {
      const sp = this.servicePointId();
      this.spInput.set(sp);
      untracked(() => this.context.setLocation(sp));
    });
    // The preview follows every server view of the queue (the feed reloads API-S01 on queue.updated).
    effect(() => {
      const sp = this.servicePointId();
      if (this.store.viewVersion() === 0) return;
      untracked(() => void this.loadPreview(sp));
    });
  }

  /** API-S25. Out-of-order answers are dropped; a failure keeps the last preview. */
  private async loadPreview(servicePointId: string): Promise<void> {
    const seq = ++this.previewSeq;
    try {
      const preview = await this.api.nextPreview(servicePointId);
      if (seq !== this.previewSeq || servicePointId !== this.servicePointId()) return;
      this.store.setServicePoint(preview.service_point);
      this.nextEntry.set(preview.next ?? null);
      this.previewLoaded.set(true);
    } catch {
      // the room card simply keeps the last preview; commands still report their own errors
    }
  }

  protected async togglePause(): Promise<void> {
    const sp = this.servicePointId();
    const state = await this.commands.setPaused(sp, !this.paused());
    if (state) this.store.setServicePoint(state);
  }

  protected go(): void {
    const station = this.stationInput().trim().toUpperCase();
    const sp = this.spInput().trim().toUpperCase();
    if (!station || !sp) return;
    void this.router.navigate(['/call', station, sp]);
  }

  protected transferSoon(): void {
    this.toast.show(this.t('staff.call.transfer.soon'));
  }

  protected async callNext(): Promise<void> {
    this.fold(await this.commands.callNext(this.servicePointId()));
  }

  protected async recall(entry = this.current()): Promise<void> {
    if (entry) this.fold(await this.commands.recall(entry));
  }

  protected async skip(): Promise<void> {
    const entry = this.current();
    if (entry) this.fold(await this.commands.skip(entry));
  }

  protected async noShow(entry = this.current()): Promise<void> {
    if (entry) this.fold(await this.commands.noShow(entry));
  }

  protected async serveStart(): Promise<void> {
    const entry = this.current();
    if (entry) this.fold(await this.commands.serveStart(entry));
  }

  protected async done(): Promise<void> {
    const entry = this.current();
    if (entry) this.fold(await this.commands.serveComplete(entry));
  }

  protected async removeCategory(): Promise<void> {
    const entry = this.current();
    if (entry && (await this.commands.removeCategory(entry))) {
      this.store.upsert({ ...entry, category: 'STANDARD' });
      this.feed.refresh();
    }
  }

  /** Apply a command's entry at once, then reload the view (order and counts may have moved). */
  private fold(res: EntryResponse | null | undefined): void {
    const entry: QueueEntryView | undefined = res?.entry;
    if (entry) this.store.upsert(entry);
    if (res !== undefined) this.feed.scheduleRefresh();
  }

  /** Space or Enter calls next, D done, R recall, S skip: never while typing in a field (SCR-11 keyboard use). */
  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (event.altKey || event.ctrlKey || event.metaKey || target?.closest('input, textarea, select, button, [contenteditable]')) return;
    const key = event.key.toLowerCase();
    if (key === ' ' || key === 'enter') {
      if (this.canCallNext() && !this.commands.busy()) this.callNext();
    } else if (key === 'd') {
      this.done();
    } else if (key === 'r') {
      this.recall();
    } else if (key === 's') {
      this.skip();
    } else {
      return;
    }
    event.preventDefault();
  }
}
