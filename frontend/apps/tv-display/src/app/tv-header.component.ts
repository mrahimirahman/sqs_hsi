import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { I18nService } from '@hqs/i18n';
import { TvLabels } from './labels';
import { StationColumn } from './tv.store';

/** What the header chip reports: the stream state, or `stale` when heartbeats stopped. */
export type ChipState = 'connecting' | 'live' | 'polling' | 'stale' | 'closed';

const TIME_ZONE = 'Asia/Kuala_Lumpur';

/** Navy header: hospital mark,the stations this TV serves, the stream chip and the clock. */
@Component({
  selector: 'app-tv-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="tv-header">
      <div class="tv-header__brand">
        <span class="tv-header__logo" aria-hidden="true">
          <span class="hqs-icon">local_hospital</span>
        </span>
        <div class="tv-header__names">
          <div class="tv-header__hospital">{{ labels.primary('common.hospital') }}</div>
          <div class="tv-header__area">{{ area() || labels.primary('tv.title') }}</div>
        </div>
      </div>
      <div class="tv-header__right">
        <span class="tv-chip" [attr.data-state]="state()" role="status">
          <span class="tv-chip__dot" aria-hidden="true"></span>
          <span>{{ labels.primary('tv.conn.' + state()) }}</span>
          <span class="tv-chip__en">· {{ labels.secondary('tv.conn.' + state()) }}</span>
        </span>
        <div class="tv-header__clock">
          <div class="tv-header__time">{{ time() }}</div>
          <div class="tv-header__date">{{ date() }}</div>
        </div>
      </div>
    </header>
  `,
})
export class TvHeaderComponent {
  protected readonly labels = inject(TvLabels);
  private readonly i18n = inject(I18nService);

  readonly columns = input<StationColumn[]>([]);
  readonly now = input.required<Date>();
  readonly state = input<ChipState>('connecting');

  protected readonly area = computed(() =>
    this.columns()
      .map((c) => this.labels.pick(c.names, this.labels.lang(), c.station.name))
      .filter((name) => !!name)
      .join(' · '),
  );

  protected readonly time = computed(() =>
    new Intl.DateTimeFormat(this.i18n.locale(), {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: TIME_ZONE,
    }).format(this.now()),
  );

  protected readonly date = computed(() => this.i18n.formatDate(this.now()));
}
