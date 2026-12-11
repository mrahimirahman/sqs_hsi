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
import { EntryResponse, QueueEntryView } from '@hqs/api';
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

type GridFilter = 'all' | 'waiting' | 'called' | 'missed';

/**
 * `/call/:stationId/:servicePointId` (SCR-11). Left: now serving + commands + counts. Right: the
 * queue grid. Live from the staff stream, polling every 5 s while it is down.
 */
@Component({
  selector: 'app-call-panel-page',
  imports: [FormsModule, HisShellComponent, NowServingComponent, QueueGridComponent],
  providers: [StationQueueStore, QueueFeed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
    <app-his-shell [department]="store.stationName()">
      <div class="his-titlerow">
        <h1 class="his-title">
          {{ t('staff.call.title') }}
          <span class="his-title__sub">{{ stationId() }} · {{ servicePointLabel() }}</span>
        </h1>
        <span class="hqs-chip" [class.hqs-chip--amber]="feed.polling()" [class.hqs-chip--neutral]="!feed.polling()"
          [title]="feed.polling() ? t('staff.conn.polling.hint', { s: pollSeconds }) : ''" data-testid="conn">
          <span class="conn-dot" [attr.data-state]="feed.state()"></span>
          {{ t('staff.conn.' + feed.state()) }}
        </span>
        <div class="his-actions">
          <button type="button" class="his-btn" (click)="feed.refresh()">{{ t('staff.shell.refresh') }}</button>
          <button type="button" class="his-btn" (click)="transferSoon()">{{ t('staff.call.transfer') }}</button>
        </div>
      </div>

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
        @if (spSeries().length) {
          <span class="hqs-chip hqs-chip--neutral" data-testid="sp-series">
            {{ t('staff.call.series_only', { codes: spSeries().join(', ') }) }}
          </span>
        }
        <button type="submit" class="his-btn his-btn--blue">{{ t('staff.call.go') }}</button>
        @if (stationNote(); as note) {
          <span class="hqs-chip hqs-chip--amber">{{ note }}</span>
        }
      </form>

      <div class="layout">
        <aside class="side">
          <app-now-serving
            [entry]="current()"
            [servicePointLabel]="servicePointLabel()"
            [busy]="commands.busy()"
            [canCallNext]="canCallNext()"
            (callNext)="callNext()"
            (recall)="recall()"
            (skip)="skip()"
            (noShow)="noShow()"
            (serveStart)="serveStart()"
            (done)="done()"
            (removeCategory)="removeCategory()"
          />
          <div class="hqs-tiles counts" data-testid="counts">
            @for (c of countKeys; track c) {
              <div class="hqs-tile">
                <div class="hqs-tile__value">{{ store.counts()[c] ?? 0 }}</div>
                <div class="hqs-tile__label">{{ t('staff.counts.' + c) }}</div>
              </div>
            }
          </div>
          @if (store.error(); as err) {
            <p class="hqs-note hqs-note--danger">{{ err.problem.detail || err.problem.title }}</p>
          }
          <p class="hqs-muted shortcuts" data-testid="shortcuts">{{ t('staff.call.shortcuts') }}</p>
        </aside>

        <section class="hqs-card grid-card">
          <div class="his-gridbar">
            <span class="his-gridbar__show">{{ t('staff.grid.show') }}</span>
            @for (f of filters; track f) {
              <button type="button" class="his-filter" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">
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
      </div>
    </app-his-shell>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
      gap: 14px;
      align-items: start;
    }
    .side {
      display: grid;
      gap: 12px;
    }
    .counts {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .counts .hqs-tile:first-child {
      grid-column: 1 / -1;
    }
    .grid-card {
      padding: 12px 14px 4px;
      min-width: 0;
    }
    .req {
      color: #b91c1c;
    }
    .shortcuts {
      font-size: 12px;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: 1fr;
      }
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
  protected readonly t = inject(I18nService).t;

  readonly stationId = input.required<string>();
  readonly servicePointId = input.required<string>();

  protected readonly pollSeconds = Math.round(environment.pollIntervalMs / 1000);
  protected readonly countKeys = ['waiting', 'called', 'done', 'no_show', 'priority'] as const;
  protected readonly filters: readonly GridFilter[] = ['all', 'waiting', 'called', 'missed'];
  protected readonly filter = signal<GridFilter>('all');
  protected readonly stationInput = signal('');
  protected readonly spInput = signal('');

  protected readonly current = computed(() => this.store.currentAt(this.servicePointId()));
  protected readonly canCallNext = computed(
    () => this.store.loaded() && !this.commands.busy() && !this.current(),
  );
  protected readonly servicePointLabel = computed(() => {
    const id = this.servicePointId();
    const known = this.store.entries().find((e) => e.service_point?.id === id);
    return servicePointLabel(this.current()?.service_point ?? known?.service_point, id);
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
