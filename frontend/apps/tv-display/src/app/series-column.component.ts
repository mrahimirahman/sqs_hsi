import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TicketComponent } from '@hqs/ui';
import { TvLabels } from './labels';
import { SeriesColumn } from './series';
import { TvCall } from './tv.store';

/**
 * One series of the registration hall TV (SQS HSI T1): the series letter in its colour (A teal,
 * B indigo, C gold), its name and counter range ("Pangkal 3 · Kaunter 8–10"), the current call
 * large in Sora with its counter, other counters of the series smaller, then the recent calls.
 * Numbers and counter labels only (INV-9). Calls are tracked by ticket plus flash counter, so a
 * new call or a recall flashes once, as in the station column.
 */
@Component({
  selector: 'app-series-column',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="col col--series"
      [attr.data-station]="column().station.id"
      [attr.data-series]="column().code"
      data-testid="series-column"
    >
      <header class="col__head series-head">
        <span class="hqs-series hqs-series--solid call__badge series-head__badge" [attr.data-series]="column().code" aria-hidden="true">{{
          column().code || '—'
        }}</span>
        <div class="col__names">
          <h2 class="col__name">{{ name() }}</h2>
          @if (counters()) {
            <div class="series-head__counters">{{ counters() }}</div>
          }
          @if (secondary()) {
            <div class="col__name-en">{{ secondary() }}</div>
          }
        </div>
      </header>

      <div class="col__now">
        <div class="col__label">
          {{ labels.primary('tv.now_calling') }}
          <span class="col__label-en">{{ labels.secondary('tv.now_calling') }}</span>
        </div>
        @for (call of column().nowCalling.slice(0, 1); track trackCall(call)) {
          <div class="call call--first" [class.call--flash]="flashOf(call.ticket) > 0">
            @if (call.priority) {
              <div class="call__top">
                <span class="call__priority">{{ labels.primary('tv.priority') }}</span>
              </div>
            }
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
          </div>
        } @empty {
          <div class="call call--none">
            <hqs-ticket ticket="" [size]="size()" [onDark]="true" />
            <div class="col__none">{{ labels.primary('tv.none') }} · {{ labels.secondary('tv.none') }}</div>
          </div>
        }
        @if (column().nowCalling.length > 1) {
          <div class="col__others">
            @for (call of column().nowCalling.slice(1); track trackCall(call)) {
              <div class="call call--other" [class.call--flash]="flashOf(call.ticket) > 0">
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
    </section>
  `,
  styles: `
    :host {
      display: block;
      min-height: 0;
    }
  `,
})
export class SeriesColumnComponent {
  protected readonly labels = inject(TvLabels);

  readonly column = input.required<SeriesColumn<TvCall>>();
  /** `TvStore.flashSeq()`: call counters per ticket. */
  readonly flashSeq = input<Record<string, number>>({});
  /** Font size in px of the main ticket; the other counters get about half. */
  readonly size = input<number>(160);

  protected readonly smallSize = computed(() => Math.max(40, Math.round(this.size() * 0.5)));

  /** "Pangkal 3"; without a name from the server, "Siri C". */
  protected readonly name = computed(() => {
    const named = this.pick(this.column().name, this.labels.lang());
    if (named) return named;
    const code = this.column().code;
    return code ? this.labels.primary('tv.series', { code }) : this.column().station.name;
  });

  protected readonly counters = computed(() => this.pick(this.column().counters, this.labels.lang()));

  /** The name and counters in the other language, when they read differently ("Series 3 · Counters 8–10"). */
  protected readonly secondary = computed(() => {
    const other = this.labels.other();
    const name = this.pick(this.column().name, other);
    const counters = this.pick(this.column().counters, other);
    const text = [name, counters].filter(Boolean).join(' · ');
    return text && name !== this.name() ? text : '';
  });

  protected flashOf(ticket: string): number {
    return this.flashSeq()[ticket] ?? 0;
  }

  protected trackCall(call: TvCall): string {
    return `${call.ticket}#${this.flashOf(call.ticket)}`;
  }

  private pick(m: Record<string, string> | null | undefined, lang: string): string {
    return m?.[lang] ?? '';
  }
}
