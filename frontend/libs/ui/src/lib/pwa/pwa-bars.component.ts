import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PwaService } from './pwa.service';

/**
 * The three app-level bars every HQS app shows: "new version, reload" at the top, "offline" at the
 * top, and the install banner at the bottom. Labels are inputs (BM defaults) so each app can bind
 * its translations; `showInstall` is false on provisioned devices (TV, door).
 */
@Component({
  selector: 'hqs-pwa-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pwa.updateReady()) {
      <div class="bar bar--update" role="status" data-testid="pwa-update">
        <span>{{ updateText() }}</span>
        <button type="button" class="bar__btn" (click)="pwa.reload()">{{ reloadText() }}</button>
      </div>
    }
    @if (!pwa.online()) {
      <div class="bar bar--offline" role="status" data-testid="pwa-offline">
        <span class="dot"></span><span>{{ offlineText() }}</span>
      </div>
    }
    @if (showInstall() && pwa.canInstall() && !pwa.installed()) {
      <div class="install" role="dialog" aria-label="Install" data-testid="pwa-install">
        <div class="install__text">
          <b>{{ installTitle() }}</b>
          <span>{{ installBody() }}</span>
        </div>
        <div class="install__actions">
          <button type="button" class="install__later" (click)="pwa.dismissInstall()">{{ installLater() }}</button>
          <button type="button" class="install__yes" (click)="pwa.install()">{{ installYes() }}</button>
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .bar {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 50;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 10px max(16px, env(safe-area-inset-left)) 10px max(16px, env(safe-area-inset-right));
      padding-top: calc(10px + env(safe-area-inset-top, 0px));
      font-size: 14px;
      font-weight: 600;
      animation: slide-down 200ms ease-out;
    }
    .bar--update {
      background: var(--hqs-navy);
      color: var(--hqs-on-dark);
    }
    .bar--offline {
      background: var(--hqs-amber-bg);
      color: var(--hqs-amber-text);
    }
    .bar--update + .bar--offline {
      top: 44px;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
      animation: pulse 1.6s ease-in-out infinite;
    }
    .bar__btn {
      border: 1px solid rgba(255, 255, 255, 0.6);
      background: transparent;
      color: inherit;
      border-radius: var(--hqs-radius-pill);
      padding: 6px 14px;
      font-weight: 700;
      min-height: 32px;
      cursor: pointer;
    }
    .install {
      position: fixed;
      left: max(12px, env(safe-area-inset-left));
      right: max(12px, env(safe-area-inset-right));
      bottom: max(12px, env(safe-area-inset-bottom));
      z-index: 50;
      display: grid;
      gap: 12px;
      padding: 14px 16px;
      background: var(--hqs-surface);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius-lg);
      box-shadow: 0 12px 32px rgba(15, 42, 61, 0.18);
      animation: slide-up 220ms ease-out;
    }
    @media (min-width: 720px) {
      .install {
        left: auto;
        right: 20px;
        bottom: 20px;
        width: 420px;
      }
    }
    .install__text {
      display: grid;
      gap: 2px;
      font-size: 14px;
    }
    .install__text span {
      color: var(--hqs-muted);
    }
    .install__actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .install__yes,
    .install__later {
      min-height: var(--hqs-touch);
      padding: 0 18px;
      border-radius: var(--hqs-radius-pill);
      font-weight: 700;
      cursor: pointer;
    }
    .install__yes {
      border: 0;
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
    }
    .install__later {
      border: 1px solid var(--hqs-line);
      background: transparent;
      color: var(--hqs-text);
    }
    @keyframes slide-down {
      from {
        transform: translateY(-100%);
      }
    }
    @keyframes slide-up {
      from {
        transform: translateY(24px);
        opacity: 0;
      }
    }
    @keyframes pulse {
      50% {
        opacity: 0.35;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bar,
      .install,
      .dot {
        animation: none;
      }
    }
  `,
})
export class PwaBarsComponent {
  protected readonly pwa = inject(PwaService);

  readonly showInstall = input(true);
  readonly updateText = input('Versi baharu tersedia');
  readonly reloadText = input('Muat semula');
  readonly offlineText = input('Mod terhad: sambungan terputus, data mungkin tidak terkini');
  readonly installTitle = input('Pasang aplikasi');
  readonly installBody = input('Buka dengan satu ketukan dan terima notifikasi giliran');
  readonly installYes = input('Pasang');
  readonly installLater = input('Nanti');
}
