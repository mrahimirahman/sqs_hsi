import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { I18nService } from '@hqs/i18n';
import { CapacityAlert, CapacityAlertEvent, ManagementApi } from '../management/management.api';
import { QueueFeed } from '../queue/queue-feed.service';

/**
 * Amber banner over the call panel while the station has an active capacity alert (API-A22): "Masa menunggu
 * melebihi 45 min di Klinik Ortopedik". Loads API-S26 when the station changes and after the staff stream
 * reconnects, then follows EV-17 `station.alert_raised` / EV-18 `station.alert_cleared` from the page's feed.
 */
@Component({
  selector: 'app-capacity-alert-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (a of alerts(); track a.kind) {
      <div class="cap-alert" role="alert" data-testid="capacity-alert" [attr.data-kind]="a.kind">
        <span class="hqs-icon" aria-hidden="true">{{ a.kind === 'WAIT' ? 'hourglass_top' : 'groups' }}</span>
        <div class="cap-alert__text">
          <strong>{{ message(a) }}</strong>
          <span class="cap-alert__detail">{{ detail(a) }}</span>
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .cap-alert {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-sm);
      margin: 0 0 var(--hqs-space-sm);
      padding: var(--hqs-space-xs) var(--hqs-space-sm);
      background: var(--hqs-amber-bg);
      color: var(--hqs-amber-text);
      border: 1px solid var(--hqs-attention);
      border-left-width: 6px;
      border-radius: var(--hqs-radius-sm);
    }
    .cap-alert .hqs-icon {
      font-size: 26px;
      color: var(--hqs-amber-text);
    }
    .cap-alert__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .cap-alert__detail {
      font-size: 13px;
    }
  `,
})
export class CapacityAlertBannerComponent {
  private readonly api = inject(ManagementApi);
  private readonly feed = inject(QueueFeed, { optional: true });
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly stationId = input.required<string>();

  /** Active alerts of the station, at most one per kind. */
  readonly alerts = signal<CapacityAlert[]>([]);
  private loadSeq = 0;

  constructor() {
    effect(() => {
      const id = this.stationId();
      untracked(() => {
        this.alerts.set([]);
        void this.load(id);
      });
    });
    // after an outage, the stream replays from Last-Event-ID only within its retention; reload to be sure
    let wasDown = false;
    effect(() => {
      const state = this.feed?.state();
      if (state === 'live' && wasDown) untracked(() => void this.load(this.stationId()));
      wasDown = state === 'polling';
    });
    const sub = this.feed?.events$.subscribe((event) => {
      if (event.type === 'station.alert_raised' || event.type === 'station.alert_cleared') {
        this.apply(event.type, event.data as CapacityAlertEvent);
      }
    });
    inject(DestroyRef).onDestroy(() => sub?.unsubscribe());
  }

  private async load(stationId: string): Promise<void> {
    if (!stationId) return;
    const seq = ++this.loadSeq;
    try {
      const alerts = await this.api.stationAlerts(stationId);
      if (seq === this.loadSeq && stationId === this.stationId()) this.alerts.set(alerts.filter((a) => a.active));
    } catch {
      // no banner when the read fails; the stream still brings changes
    }
  }

  /** Fold EV-17 / EV-18 into the list. */
  apply(type: string, data: CapacityAlertEvent | null | undefined): void {
    if (!data?.kind || data.station_id !== this.stationId()) return;
    const kind = data.kind;
    if (type === 'station.alert_cleared') {
      this.alerts.update((all) => all.filter((a) => a.kind !== kind));
      return;
    }
    const alert: CapacityAlert = {
      id: data.alert_id ?? 0,
      station: { id: data.station_id, name_bm: data.station_name?.ms ?? data.station_id, name_en: data.station_name?.en ?? data.station_id },
      kind,
      value: data.value ?? 0,
      peak_value: data.value ?? 0,
      threshold: data.threshold ?? 0,
      raised_at: data.raised_at ?? data.at ?? new Date().toISOString(),
      active: true,
    };
    this.alerts.update((all) => [...all.filter((a) => a.kind !== kind), alert]);
  }

  protected message(a: CapacityAlert): string {
    const station = this.i18n.lang() === 'en' ? a.station.name_en || a.station.name_bm : a.station.name_bm || a.station.name_en;
    return this.t(`staff.capacity.banner.${a.kind}`, { min: a.threshold, n: a.threshold, station });
  }

  protected detail(a: CapacityAlert): string {
    return this.t(`staff.capacity.banner.detail.${a.kind}`, { value: a.value, time: this.i18n.formatTime(a.raised_at) });
  }
}
