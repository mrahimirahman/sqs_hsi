import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { I18nService, Lang } from '@hqs/i18n';
import { TicketComponent } from '@hqs/ui';

/**
 * Navy header (SQS HSI P3): hospital tile and line, BM | EN toggle, the ticket and a slot for a
 * status chip. Full-bleed on phones; the inner row is centred on wider screens.
 */
@Component({
  selector: 'app-tracker-header',
  imports: [TicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="hdr">
      <div class="inner">
        <div class="row">
          <div class="brand-wrap">
            <span class="logo" aria-hidden="true"><span class="hqs-icon">local_hospital</span></span>
            <div class="brand">{{ t('common.hospital') }} · {{ t('tracker.title') }}</div>
          </div>
          <div class="hqs-lang lang" role="group" aria-label="Language">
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
      </div>
    </header>
  `,
  styles: `
    .hdr {
      background: var(--hqs-navy);
      color: var(--hqs-on-dark);
      padding: calc(var(--hqs-space-lg) + env(safe-area-inset-top, 0px)) var(--hqs-gutter)
        var(--hqs-space-xl);
    }
    .inner {
      max-width: 1040px;
      margin: 0 auto;
      display: grid;
      gap: var(--hqs-space-md);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--hqs-space-sm);
    }
    .row--bottom {
      align-items: flex-end;
      flex-wrap: wrap;
      padding-top: var(--hqs-space-xs);
    }
    .row--bottom hqs-ticket {
      min-width: 0;
    }
    .brand-wrap {
      display: flex;
      align-items: center;
      gap: var(--hqs-space-sm);
      min-width: 0;
    }
    .logo {
      flex: none;
      width: 40px;
      height: 40px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--hqs-radius);
      background: var(--hqs-navy-card);
      border: 1px solid var(--hqs-navy-line);
      color: var(--hqs-on-dark);
      font-size: 18px;
    }
    .brand {
      font-size: 16px;
      line-height: 1.4;
      color: var(--hqs-on-dark-muted);
    }
    /* Dark BM | EN pill: navy card track, teal active segment */
    .lang {
      flex: none;
      padding: var(--hqs-space-micro);
      background: var(--hqs-navy-card);
      border: 1px solid var(--hqs-navy-line);
    }
    .lang button {
      min-height: var(--hqs-touch);
      color: var(--hqs-on-dark-muted);
      font-size: 16px;
      transition:
        background-color var(--hqs-ease-state),
        color var(--hqs-ease-state);
    }
    .lang button:hover {
      color: var(--hqs-on-dark);
    }
    .lang button[aria-pressed='true'] {
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
    }
    .lang button:focus-visible {
      outline: 3px solid var(--hqs-teal-on-dark);
      outline-offset: 2px;
    }
    @media (min-width: 768px) {
      .hdr {
        padding-left: var(--hqs-space-lg);
        padding-right: var(--hqs-space-lg);
      }
      .logo {
        width: 48px;
        height: 48px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .lang button {
        transition: none;
      }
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
