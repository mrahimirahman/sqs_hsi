import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { PublicVisitsApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';

const STORAGE_PREFIX = 'hqs.reminders.';

/**
 * "Ingatkan saya untuk temujanji akan datang" (API-P17, docs/spec/07 §3): keeps this browser's Web Push
 * subscription against the patient of this visit, so the day-before reminder reaches the phone before the next
 * visit exists. The browser only ever holds the visit token; the patient id stays on the server. Shown on the
 * waiting and done screens of the tracker.
 */
@Component({
  selector: 'app-reminder-opt-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card reminder" data-testid="reminder-opt-in">
      <span class="reminder__icon" aria-hidden="true"><span class="hqs-icon">event_upcoming</span></span>
      <div class="reminder__text">
        <h2>{{ state() === 'on' ? t('reminders.on') : t('reminders.title') }}</h2>
        <p class="hqs-muted">{{ t('reminders.hint') }}</p>
      </div>
      @if (state() === 'on') {
        <button
          type="button"
          class="hqs-btn hqs-btn--secondary hqs-btn--block"
          data-testid="reminder-off"
          (click)="disable()"
        >
          <span class="hqs-icon" aria-hidden="true">notifications_off</span>
          {{ t('reminders.off_button') }}
        </button>
      } @else {
        <button
          type="button"
          class="hqs-btn hqs-btn--secondary hqs-btn--block"
          data-testid="reminder-on"
          [disabled]="state() === 'busy'"
          [attr.aria-busy]="state() === 'busy'"
          (click)="enable()"
        >
          <span class="hqs-icon" aria-hidden="true">event_available</span>
          {{ t('reminders.button') }}
        </button>
      }
    </section>
  `,
  styles: `
    .reminder {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--hqs-space-sm) var(--hqs-space-md);
      align-items: start;
      padding: var(--hqs-space-lg);
    }
    .reminder__icon {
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
    .reminder__text {
      display: grid;
      gap: var(--hqs-space-micro);
    }
    .reminder h2 {
      font-size: 18px;
      font-weight: 600;
      line-height: 26px;
    }
    .reminder p {
      font-size: 16px;
      line-height: 24px;
    }
    .reminder button {
      grid-column: 1 / -1;
    }
  `,
})
export class ReminderOptInComponent {
  private readonly api = inject(PublicVisitsApi);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  /** Absent outside a service-worker build (dev server, unit tests): the button then explains that push is unavailable. */
  private readonly swPush = inject(SwPush, { optional: true });
  protected readonly t = this.i18n.t;

  /** The visit token of the tracker; the server resolves the patient from it. */
  readonly token = input.required<string>();
  protected readonly state = signal<'off' | 'busy' | 'on'>('off');

  constructor() {
    // remembered per visit token on this browser only; a later visit offers the button again (a repeat is a refresh)
    effect(() => {
      const token = this.token();
      if (this.state() !== 'busy') this.state.set(readEndpoint(token) ? 'on' : 'off');
    });
  }

  protected async enable(): Promise<void> {
    if (this.state() !== 'off') return;
    if (!this.swPush?.isEnabled) {
      this.toast.show(this.t('push.unsupported'));
      return;
    }
    this.state.set('busy');
    try {
      const cfg = await this.api.pushConfig();
      if (!cfg.enabled) {
        this.state.set('off');
        this.toast.show(this.t('push.unsupported'));
        return;
      }
      const sub = await this.swPush.requestSubscription({ serverPublicKey: cfg.vapid_public_key });
      const json = sub.toJSON();
      const p256dh = json.keys?.['p256dh'];
      const auth = json.keys?.['auth'];
      if (!json.endpoint || !p256dh || !auth) throw new Error('subscription without keys');
      await this.api.subscribeReminders(this.token(), {
        endpoint: json.endpoint,
        keys: { p256dh, auth },
        language: this.i18n.lang(),
      });
      writeEndpoint(this.token(), json.endpoint);
      this.state.set('on');
      this.toast.show(this.t('reminders.on'));
    } catch {
      this.state.set('off');
      const denied = typeof Notification !== 'undefined' && Notification.permission === 'denied';
      this.toast.show(this.t(denied ? 'push.denied' : 'reminders.error'));
    }
  }

  protected async disable(): Promise<void> {
    if (this.state() !== 'on') return;
    const endpoint = readEndpoint(this.token());
    this.state.set('busy');
    try {
      if (endpoint) await this.api.unsubscribeReminders(this.token(), endpoint);
      writeEndpoint(this.token(), null);
      this.state.set('off');
      this.toast.show(this.t('reminders.off'));
    } catch {
      this.state.set('on');
      this.toast.show(this.t('common.error.generic'));
    }
  }
}

function readEndpoint(token: string): string | null {
  try {
    return token ? localStorage.getItem(STORAGE_PREFIX + token) : null;
  } catch {
    return null;
  }
}

function writeEndpoint(token: string, endpoint: string | null): void {
  try {
    if (endpoint) localStorage.setItem(STORAGE_PREFIX + token, endpoint);
    else localStorage.removeItem(STORAGE_PREFIX + token);
  } catch {
    // private mode or storage blocked: the state is simply not remembered
  }
}
