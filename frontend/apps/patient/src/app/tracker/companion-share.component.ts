import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ApiError, CompanionList, PublicVisitsApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { QrCodeComponent } from './qr-code.component';

const STORAGE_PREFIX = 'hqs.companions.';

/**
 * "Kongsi dengan peneman" (API-P19): the patient creates a read-only tracker link for a family member and shows it
 * as a QR code, copies it or hands it to the phone's share sheet. The share URL is returned only once by the server
 * (only its hash is kept there), so this browser remembers the URLs it created, per visit token, to show the QR again.
 * The patient can list and revoke the links; nothing is requested until the card is opened.
 */
@Component({
  selector: 'app-companion-share',
  imports: [QrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card share" data-testid="companion-share">
      <span class="share__icon" aria-hidden="true"><span class="hqs-icon">group_add</span></span>
      <div class="share__text">
        <h2>{{ t('companion.share.title') }}</h2>
        <p class="hqs-muted">{{ t('companion.share.hint') }}</p>
      </div>

      @if (shown(); as url) {
        <div class="share__qr" data-testid="companion-qr">
          <app-qr-code [value]="url" [size]="200" [label]="t('companion.share.qr_label')" />
          <p class="hqs-muted">{{ t('companion.share.scan') }}</p>
          <code class="share__url" data-testid="companion-url">{{ url }}</code>
          <div class="share__buttons">
            <button type="button" class="hqs-btn hqs-btn--secondary" data-testid="companion-copy" (click)="copy(url)">
              <span class="hqs-icon" aria-hidden="true">content_copy</span>
              {{ t('companion.share.copy') }}
            </button>
            @if (canShare) {
              <button type="button" class="hqs-btn hqs-btn--secondary" data-testid="companion-native" (click)="shareNative(url)">
                <span class="hqs-icon" aria-hidden="true">share</span>
                {{ t('companion.share.native') }}
              </button>
            }
          </div>
        </div>
      }

      @if (list(); as l) {
        @if (activeLinks().length) {
          <div class="share__list">
            <h3>{{ t('companion.list.title', { n: l.active, max: l.companion_max }) }}</h3>
            <ul>
              @for (link of activeLinks(); track link.companion_id; let i = $index) {
                <li data-testid="companion-link">
                  <span class="share__item">
                    {{ t('companion.list.item', { n: i + 1, time: i18n.formatTime(link.created_at) }) }}
                    @if (link.push_subscribed) {
                      <span class="hqs-muted"> · {{ t('companion.list.push') }}</span>
                    }
                  </span>
                  <span class="share__actions">
                    @if (urls()[link.companion_id]; as url) {
                      <button type="button" class="hqs-btn hqs-btn--ghost" (click)="shown.set(url)">
                        <span class="hqs-icon" aria-hidden="true">qr_code_2</span>
                        <span class="hqs-visually-hidden">{{ t('companion.share.qr_label') }}</span>
                      </button>
                    }
                    <button
                      type="button"
                      class="hqs-btn hqs-btn--ghost"
                      data-testid="companion-revoke"
                      [disabled]="busy()"
                      (click)="revoke(link.companion_id)"
                    >
                      {{ t('companion.revoke') }}
                    </button>
                  </span>
                </li>
              }
            </ul>
          </div>
        }
      }

      <button
        type="button"
        class="hqs-btn hqs-btn--secondary hqs-btn--block share__create"
        data-testid="companion-create"
        [disabled]="busy()"
        [attr.aria-busy]="busy()"
        (click)="create()"
      >
        <span class="hqs-icon" aria-hidden="true">share</span>
        {{ t('companion.share.button') }}
      </button>
    </section>
  `,
  styles: `
    .share {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--hqs-space-sm) var(--hqs-space-md);
      align-items: start;
      padding: var(--hqs-space-lg);
    }
    .share__icon {
      width: 44px;
      height: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--hqs-radius);
      background: var(--hqs-teal-soft);
      color: var(--hqs-on-teal-soft);
      font-size: 22px;
    }
    .share__text {
      display: grid;
      gap: var(--hqs-space-micro);
    }
    .share h2 {
      font-size: 18px;
      font-weight: 600;
      line-height: 26px;
    }
    .share p {
      font-size: 16px;
      line-height: 24px;
    }
    .share__qr,
    .share__list,
    .share__create {
      grid-column: 1 / -1;
    }
    .share__qr {
      display: grid;
      justify-items: center;
      gap: var(--hqs-space-sm);
      text-align: center;
    }
    .share__url {
      max-width: 100%;
      overflow-wrap: anywhere;
      font-size: 14px;
      color: var(--hqs-muted);
    }
    .share__buttons {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--hqs-space-sm);
    }
    .share__list h3 {
      font-size: 16px;
      font-weight: 600;
      line-height: 24px;
    }
    .share__list ul {
      list-style: none;
      margin: var(--hqs-space-xs) 0 0;
      padding: 0;
      display: grid;
      gap: var(--hqs-space-xs);
    }
    .share__list li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-xs) 0;
      border-top: 1px solid var(--hqs-line);
    }
    .share__actions {
      display: inline-flex;
      gap: var(--hqs-space-xs);
    }
  `,
})
export class CompanionShareComponent {
  private readonly api = inject(PublicVisitsApi);
  protected readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly t = this.i18n.t;

  /** The patient's own visit token; a companion link never sees this card. */
  readonly token = input.required<string>();

  protected readonly list = signal<CompanionList | null>(null);
  protected readonly shown = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Share URLs this browser created, by companion id (the server cannot return them again). */
  protected readonly urls = signal<Record<string, string>>({});
  protected readonly activeLinks = computed(() => (this.list()?.items ?? []).filter((l) => l.active));
  protected readonly canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  /** Create a link, show its QR, then refresh the list. 409 TOO_MANY_COMPANIONS shows the list to revoke from. */
  protected async create(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.urls.set(readUrls(this.token()));
    try {
      const created = await this.api.createCompanion(this.token());
      this.urls.update((u) => ({ ...u, [created.companion_id]: created.share_url }));
      writeUrls(this.token(), this.urls());
      this.shown.set(created.share_url);
    } catch (err) {
      const e = ApiError.from(err);
      const extra = e.problem as { companion_max?: number };
      const max = extra.companion_max ?? this.list()?.companion_max ?? 2;
      this.toast.show(e.is('TOO_MANY_COMPANIONS') ? this.t('companion.too_many', { max }) : this.t('companion.error'));
    }
    await this.load();
    this.busy.set(false);
  }

  protected async revoke(companionId: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.api.revokeCompanion(this.token(), companionId);
      const url = this.urls()[companionId];
      if (url && this.shown() === url) this.shown.set(null);
      this.urls.update((u) => {
        const next = { ...u };
        delete next[companionId];
        return next;
      });
      writeUrls(this.token(), this.urls());
      this.toast.show(this.t('companion.revoked'));
    } catch {
      this.toast.show(this.t('common.error.generic'));
    }
    await this.load();
    this.busy.set(false);
  }

  protected async copy(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.toast.show(this.t('companion.share.copied'));
    } catch {
      this.toast.show(this.t('common.error.generic'));
    }
  }

  protected async shareNative(url: string): Promise<void> {
    try {
      await navigator.share({ title: this.t('companion.share.native_text'), text: this.t('companion.share.native_text'), url });
    } catch {
      // the patient closed the share sheet: nothing to do
    }
  }

  private async load(): Promise<void> {
    try {
      this.list.set(await this.api.listCompanions(this.token()));
    } catch {
      // the list is a convenience; the created link is already on screen
    }
  }
}

function readUrls(token: string): Record<string, string> {
  try {
    const raw = token ? localStorage.getItem(STORAGE_PREFIX + token) : null;
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeUrls(token: string, urls: Record<string, string>): void {
  try {
    if (Object.keys(urls).length) localStorage.setItem(STORAGE_PREFIX + token, JSON.stringify(urls));
    else localStorage.removeItem(STORAGE_PREFIX + token);
  } catch {
    // storage blocked: the QR is simply not shown again after a reload
  }
}
