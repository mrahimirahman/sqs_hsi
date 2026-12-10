import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { I18nService, Lang } from '@hqs/i18n';
import { TicketComponent } from '@hqs/ui';

/** Navy header: hospital line, language toggle, the ticket and a slot for a status chip. */
@Component({
  selector: 'app-tracker-header',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="hdr">
      <div class="row">
        <div class="brand">{{ t('common.hospital') }} · {{ t('tracker.title') }}</div>
        <div class="hqs-lang" role="group" aria-label="Language">
          <button
            type="button"
            [attr.aria-pressed]="i18n.lang() === 'ms'"
            (click)="setLang('ms')"
          >
            BM
          </button>
          <button
            type="button"
            [attr.aria-pressed]="i18n.lang() === 'en'"
            (click)="setLang('en')"
          >
            EN
          </button>
        </div>
      </div>
      <div class="row row--bottom">
        <hqs-ticket
          [ticket]="ticket()"
          [caption]="t('tracker.ticket_caption')"
          [size]="56"
          [onDark]="true"
        />
        <ng-content />
      </div>
    </header>
  `,
  styles: `
    .hdr {
      background: var(--hqs-navy);
      color: var(--hqs-on-dark);
      padding: 14px var(--hqs-gutter) 18px;
      border-radius: 0 0 var(--hqs-radius-lg) var(--hqs-radius-lg);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .row--bottom {
      margin-top: 14px;
      align-items: flex-end;
    }
    .brand {
      font-size: 14px;
      font-weight: 500;
      color: var(--hqs-on-dark-muted);
    }
  `,
})
export class TrackerHeaderComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  readonly ticket = input<string | null | undefined>('');

  protected setLang(lang: Lang): void {
    this.i18n.setLang(lang);
  }
}
