import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { QueueEntryView } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { JourneyTicksComponent } from '../queue/journey-ticks.component';
import { categoryTone, entryCategoryLabel, isMissed, patientName, seriesCode, seriesTone, servicePointLabel } from '../queue/labels';

/** Entry rows as the backend sends them; the presence column shows the counter-scan arrival (REQ-43) and the virtual flag. */
type GridEntry = QueueEntryView & { presence?: 'PHYSICAL' | 'VIRTUAL' | string };

/**
 * The station queue as an HIS grid (SCR-11): ticket, category, status, presence, patient,
 * appointment, waiting "(n min)", journey ticks and the row commands for skipped/no-show entries.
 */
@Component({
  selector: 'app-queue-grid',
  imports: [JourneyTicksComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="his-grid-wrap">
      <table class="his-grid">
        <thead>
          <tr>
            <th>{{ t('staff.grid.col.no') }}</th>
            <th>{{ t('staff.grid.col.ticket') }}</th>
            <th>{{ t('staff.grid.col.category') }}</th>
            <th>{{ t('staff.grid.col.status') }}</th>
            <th>{{ t('staff.grid.col.presence') }}</th>
            <th>{{ t('staff.grid.col.patient') }}</th>
            <th>{{ t('staff.grid.col.appointment') }}</th>
            <th>{{ t('staff.grid.col.waiting') }}</th>
            <th>{{ t('staff.grid.col.journey') }}</th>
            <th>{{ t('staff.grid.col.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          @for (e of entries(); track e.entry_id; let i = $index) {
            <tr
              [class.is-current]="e.service_point?.id === servicePointId() && (e.status === 'CALLED' || e.status === 'SERVING')"
              [class.is-ineligible]="!e.eligible && e.status === 'WAITING'"
            >
              <td [attr.data-label]="t('staff.grid.col.no')">{{ i + 1 }}</td>
              <td class="ticket" [attr.data-label]="t('staff.grid.col.ticket')">
                {{ e.ticket }}
                @if ((e.group_size ?? 0) > 1) {
                  <span class="hqs-icon" data-testid="family" role="img" style="font-size: 18px; vertical-align: middle; margin-left: 4px"
                        [attr.aria-label]="t('staff.grid.family', { n: e.group_size })" [title]="t('staff.grid.family', { n: e.group_size })">family_restroom</span>
                }
              </td>
              <td [attr.data-label]="t('staff.grid.col.category')">
                <span [class]="'cat cat--' + tone(e)" data-testid="category">
                  @if (series(e); as s) {
                    <span [class]="'cat__code hqs-series hqs-series--solid hqs-series--' + seriesTone(s)" [title]="t('staff.series.title', { code: s })">{{ s }}</span>
                  }
                  {{ categoryLabel(e) }}
                </span>
                @if (e.late) {
                  <span class="hqs-chip hqs-chip--amber late" data-testid="late" [title]="t('staff.grid.late_title', { n: e.late_min ?? '' })">
                    {{ t('staff.grid.late') }}
                  </span>
                }
              </td>
              <td [attr.data-label]="t('staff.grid.col.status')">
                <span class="hqs-chip" [class]="'hqs-chip status-' + e.status">
                  {{ t('staff.status.' + e.status) }}
                  @if (e.status !== 'WAITING' && e.call_count) {
                    <span>{{ e.call_count }}×</span>
                  }
                </span>
                @if (e.status === 'CALLED' || e.status === 'SERVING') {
                  <span class="reason">{{ spLabel(e) }}</span>
                } @else if (e.reason && e.status === 'WAITING') {
                  <span class="reason">{{ reasonLabel(e.reason) }}</span>
                }
                @if (e.requeue_count && e.status === 'WAITING') {
                  <span class="reason" data-testid="requeued">{{ t('staff.grid.requeued') }}</span>
                }
              </td>
              <td [attr.data-label]="t('staff.grid.col.presence')">
                @if (e.arrived_at) {
                  <span class="hqs-chip hqs-chip--success" data-testid="arrived">{{ t('staff.presence.ARRIVED', { time: i18n.formatTime(e.arrived_at) }) }}</span>
                } @else {
                  <span class="reason" data-testid="not-arrived">{{ t('staff.presence.NOT_ARRIVED') }}</span>
                }
                @if (e.presence === 'VIRTUAL') {
                  <span class="reason">{{ t('staff.presence.VIRTUAL') }}</span>
                }
              </td>
              <td [attr.data-label]="t('staff.grid.col.patient')">
                <div class="patient">
                  <span class="patient__name">{{ name(e) || '—' }}</span>
                  <span class="patient__meta">{{ patientMeta(e) }}</span>
                </div>
              </td>
              <td [attr.data-label]="t('staff.grid.col.appointment')">{{ i18n.formatTime(e.appointment_at) || '—' }}</td>
              <td class="wait" [attr.data-label]="t('staff.grid.col.waiting')">
                @if (e.waiting_min !== null && e.waiting_min !== undefined) {
                  {{ t('staff.grid.minutes', { n: e.waiting_min }) }}
                }
              </td>
              <td [attr.data-label]="t('staff.grid.col.journey')"><app-journey-ticks [steps]="e.journey" /></td>
              <td [attr.data-label]="t('staff.grid.col.actions')">
                <div class="row-actions">
                  @if (missed(e)) {
                    <button type="button" class="hqs-btn hqs-btn--secondary" [disabled]="busy()" (click)="recall.emit(e)">
                      {{ t('staff.call.recall') }}
                    </button>
                    @if (e.status === 'SKIPPED') {
                      <button type="button" class="hqs-btn hqs-btn--danger" [disabled]="busy()" (click)="noShow.emit(e)">
                        {{ t('staff.call.no_show') }}
                      </button>
                    }
                  }
                </div>
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="10" class="empty">{{ t('staff.grid.empty') }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class QueueGridComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly entries = input.required<readonly GridEntry[]>();
  readonly servicePointId = input<string>('');
  readonly busy = input<boolean>(false);

  readonly recall = output<QueueEntryView>();
  readonly noShow = output<QueueEntryView>();

  /** Series letter from the entry (A, B, C …); never derived from the ticket text. */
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

  protected name(e: QueueEntryView): string {
    return patientName(e);
  }

  /** "45 yrs | F | HSI10255" as the HIS patient cell. */
  protected patientMeta(e: QueueEntryView): string {
    const p = e.patient;
    if (!p) return '';
    const parts: string[] = [];
    if (p.age !== null && p.age !== undefined) parts.push(this.t('staff.grid.years', { n: p.age }));
    if (p.sex) parts.push(p.sex);
    if (p.mrn) parts.push(p.mrn);
    return parts.join(' | ');
  }

  protected spLabel(e: QueueEntryView): string {
    return servicePointLabel(e.service_point);
  }

  protected reasonLabel(reason: string): string {
    const key = `staff.reason.${reason}`;
    const text = this.t(key);
    return text === key ? reason : text;
  }

  protected missed(e: QueueEntryView): boolean {
    return isMissed(e.status);
  }
}
