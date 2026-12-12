import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { TicketComponent } from '@hqs/ui';
import { TvLabels } from './labels';
import { StationColumn, TvCall } from './tv.store';

/**
 * One station on the TV: "Now calling" (the newest call large, other rooms smaller), the last
 * three calls and the waiting count. Numbers and room labels only (INV-9).
 *
 * A call element is tracked by ticket plus its flash counter, so a new call or a recall creates
 * a fresh element and the CSS flash animation plays once; snapshot re-syncs do not re-flash.
 */
@Component({
  selector: 'app-station-column',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="col"
      [class.col--closed]="closed()"
      [attr.data-station]="column().station.id"
    >
      <header class="col__head">
        <div class="col__names">
          <h2 class="col__name">{{ name() }}</h2>
          @if (nameSecondary()) {
            <div class="col__name-en">{{ nameSecondary() }}</div>
          }
        </div>
        @if (statusKey(); as key) {
          <span class="hqs-chip hqs-chip--amber col__status">
            {{ labels.primary(key) }} · {{ labels.secondary(key) }}
          </span>
        }
      </header>

      <div class="col__now">
        <div class="col__label">
          {{ labels.primary('tv.now_calling') }}
          <span class="col__label-en">{{ labels.secondary('tv.now_calling') }}</span>
        </div>
        @for (call of column().nowCalling.slice(0, 1); track trackCall(call)) {
          <div class="call call--first" [class.call--flash]="flashOf(call.ticket) > 0">
            <div class="call__top">
              @if (seriesOf(call.ticket); as series) {
                <span
                  class="hqs-series hqs-series--solid call__badge"
                  [attr.data-series]="series"
                  aria-hidden="true"
                  >{{ series }}</span
                >
              }
              @if (call.priority) {
                <span class="call__priority">{{ labels.primary('tv.priority') }}</span>
              }
            </div>
            <div class="call__line">
              <hqs-ticket [ticket]="call.ticket" [size]="size()" [onDark]="true" />
              <div class="call__room">
                <span class="call__arrow hqs-icon" aria-hidden="true">arrow_forward</span>
                <span class="call__room-name">{{ labels.room(call.service_point_label) || '—' }}</span>
                @if (labels.roomSecondary(call.service_point_label); as en) {
                  <span class="call__room-en">{{ en }}</span>
                }
              </div>
            </div>
            @if (call.series_name) {
              <div class="call__series">{{ local(call.series_name) }}@if (call.counters) { · {{ local(call.counters) }} }</div>
            }
          </div>
        } @empty {
          <div class="call call--none">
            <hqs-ticket ticket="" [size]="size()" [onDark]="true" />
            <div class="col__none">
              {{ labels.primary('tv.none') }} · {{ labels.secondary('tv.none') }}
            </div>
          </div>
        }
        @if (column().nowCalling.length > 1) {
          <div class="col__others">
            @for (call of column().nowCalling.slice(1); track trackCall(call)) {
              <div class="call call--other" [class.call--flash]="flashOf(call.ticket) > 0">
                @if (seriesOf(call.ticket); as series) {
                  <span
                    class="hqs-series hqs-series--solid call__badge"
                    [attr.data-series]="series"
                    aria-hidden="true"
                    >{{ series }}</span
                  >
                }
                <hqs-ticket [ticket]="call.ticket" [size]="smallSize()" [onDark]="true" />
                <div class="call__room call__room--small">
                  <span class="call__arrow hqs-icon" aria-hidden="true">arrow_forward</span>
                  <span class="call__room-name">{{ labels.room(call.service_point_label) || '—' }}</span>
                </div>
              </div>
            }
          </div>
        }
      </div>

      <div class="col__recent">
        <div class="col__label">
          {{ labels.primary('tv.recent') }}
          <span class="col__label-en">{{ labels.secondary('tv.recent') }}</span>
        </div>
        <ol class="recent">
          @for (call of column().recent; track call.ticket) {
            <li class="recent__row" [class.recent__row--no-show]="call.status === 'NO_SHOW'">
              <span class="recent__ticket hqs-number">{{ call.ticket }}</span>
              <span class="recent__room">{{ labels.room(call.service_point_label) }}</span>
              @if (call.status === 'NO_SHOW') {
                <span class="recent__tag">{{ labels.primary('tv.no_show') }}</span>
              }
            </li>
          } @empty {
            <li class="recent__row recent__row--empty">—</li>
          }
        </ol>
      </div>

      <footer class="col__foot">
        <span>
          {{ labels.primary('tv.waiting') }}
          <span class="col__label-en">{{ labels.secondary('tv.waiting') }}</span>
        </span>
        <strong class="col__waiting hqs-number">{{ column().waiting ?? '—' }}</strong>
      </footer>
    </section>
  `,
  styles: `
    :host {
      display: block;
      min-height: 0;
    }
  `,
})
export class StationColumnComponent {
  protected readonly labels = inject(TvLabels);

  readonly column = input.required<StationColumn>();
  /** `TvStore.flashSeq()`: call counters per ticket. */
  readonly flashSeq = input<Record<string, number>>({});
  /** Font size in px of the main ticket; the other rooms get about half. */
  readonly size = input<number>(160);

  protected readonly smallSize = computed(() => Math.max(40, Math.round(this.size() * 0.5)));

  protected readonly name = computed(() =>
    this.labels.pick(this.column().names, this.labels.lang(), this.column().station.name),
  );

  protected readonly nameSecondary = computed(() => {
    const other = this.labels.pick(this.column().names, this.labels.other(), '');
    return other === this.name() ? '' : other;
  });

  protected readonly statusKey = computed(() => {
    const status = this.column().status;
    return status === 'PAUSED' || status === 'CLOSED' ? `tv.status.${status}` : '';
  });

  protected readonly closed = computed(() => !!this.statusKey());

  protected flashOf(ticket: string): number {
    return this.flashSeq()[ticket] ?? 0;
  }

  protected trackCall(call: TvCall): string {
    return `${call.ticket}#${this.flashOf(call.ticket)}`;
  }

  /**
   * Series letter of a ticket ("A0005" -> "A") for the coloured badge. The letter names a series
   * (counter group), never a priority level; letters other than A, B and C get a neutral badge.
   */
  protected seriesOf(ticket: string): string {
    const letter = /^[A-Za-z]/.exec(ticket ?? '')?.[0];
    return letter ? letter.toUpperCase() : '';
  }

  /** BM or EN text of a {ms, en} map, following the display language. */
  protected local(m: Record<string, string> | null | undefined): string {
    if (!m) return '';
    return m[this.labels.lang()] ?? m['ms'] ?? m['en'] ?? '';
  }
}
