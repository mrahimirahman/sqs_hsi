import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PwaService } from './pwa.service';

/**
 * The three app-level bars every HQS app shows (SQS HSI I1): "new version, reload" at the top (teal),
 * "Mod terhad" offline at the top (amber), and the install sheet at the bottom. Labels are inputs (BM defaults) so each app can bind
 * its translations; `showInstall` is false on provisioned devices (TV, door).
 */
@Component({
  selector: 'hqs-pwa-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pwa.updateReady()) {
      <div class="bar bar--update" role="status" data-testid="pwa-update">
        <span class="bar__msg">
          <span class="hqs-icon bar__icon" aria-hidden="true">system_update</span>
          <span>{{ updateText() }}</span>
        </span>
        <button type="button" class="bar__btn" (click)="pwa.reload()">{{ reloadText() }}</button>
      </div>
    }
    @if (!pwa.online()) {
      <div class="bar bar--offline" role="status" data-testid="pwa-offline">
        <span class="bar__msg">
          <span class="hqs-icon bar__icon" aria-hidden="true">cloud_off</span>
          <span>{{ offlineText() }}</span>
        </span>
      </div>
    }
    @if (showInstall() && pwa.canInstall() && !pwa.installed()) {
      <div class="install" role="dialog" aria-label="Install" data-testid="pwa-install">
        <div class="install__head">
          <span class="install__tile" aria-hidden="true">
            <span class="hqs-icon">install_mobile</span>
          </span>
          <div class="install__text">
            <b>{{ installTitle() }}</b>
            <span>{{ installBody() }}</span>
          </div>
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
      z-index: 60;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--hqs-space-sm);
      min-height: 56px;
      padding: var(--hqs-space-xs) max(var(--hqs-gutter), env(safe-area-inset-right, 0px))
        var(--hqs-space-xs) max(var(--hqs-gutter), env(safe-area-inset-left, 0px));
      padding-top: calc(var(--hqs-space-xs) + env(safe-area-inset-top, 0px));
      font-size: 16px;
      font-weight: 600;
      line-height: 1.35;
      box-shadow: var(--hqs-shadow);
      animation: surface-enter-down 220ms var(--hqs-ease-enter);
    }
    .bar__msg {
      display: inline-flex;
      align-items: center;
      gap: var(--hqs-space-xs);
      min-width: 0;
    }
    .bar__icon {
      flex: none;
      font-size: 22px;
    }
    /* I1.2: teal bar, white "Muat semula" button */
    .bar--update {
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      border-bottom: 1px solid var(--hqs-navy-line);
    }
    /* I1.3: amber "Mod terhad" bar */
    .bar--offline {
      justify-content: center;
      background: var(--hqs-warning-bg);
      color: var(--hqs-warning-text);
      border-bottom: 1px solid var(--hqs-attention);
    }
    .bar--update + .bar--offline {
      top: calc(56px + env(safe-area-inset-top, 0px));
      padding-top: var(--hqs-space-xs);
    }
    .bar__btn {
      flex: none;
      min-height: var(--hqs-touch);
      padding: 0 var(--hqs-space-md);
      border: 0;
      border-radius: var(--hqs-radius);
      background: var(--hqs-surface);
      color: var(--hqs-teal);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      transition: transform var(--hqs-ease-state);
    }
    .bar__btn:active {
      transform: scale(0.98);
    }
    .bar__btn:focus-visible {
      outline: 3px solid var(--hqs-surface);
      outline-offset: 2px;
    }

    /* I1.1: install sheet pinned to the bottom on phones, floating card on wider screens */
    .install {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 60;
      display: grid;
      gap: var(--hqs-space-sm);
      padding: var(--hqs-space-md) max(var(--hqs-gutter), env(safe-area-inset-right, 0px))
        calc(var(--hqs-space-md) + env(safe-area-inset-bottom, 0px))
        max(var(--hqs-gutter), env(safe-area-inset-left, 0px));
      background: var(--hqs-surface);
      color: var(--hqs-text);
      border-top: 1px solid var(--hqs-line);
      box-shadow: 0 -2px 8px rgba(16, 40, 58, 0.06);
      animation: surface-enter-up 220ms var(--hqs-ease-enter);
    }
    @media (min-width: 720px) {
      .install {
        left: auto;
        right: var(--hqs-space-lg);
        bottom: var(--hqs-space-lg);
        width: 420px;
        padding: var(--hqs-space-md);
        border: 1px solid var(--hqs-line);
        border-radius: var(--hqs-radius-lg);
        box-shadow: var(--hqs-shadow);
      }
    }
    .install__head {
      display: flex;
      align-items: flex-start;
      gap: var(--hqs-space-sm);
    }
    .install__tile {
      flex: none;
      width: 44px;
      height: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--hqs-radius);
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
      font-size: 18px;
    }
    .install__text {
      display: grid;
      gap: 2px;
      font-size: 16px;
      line-height: 1.4;
    }
    .install__text b {
      font-weight: 600;
    }
    .install__text span {
      color: var(--hqs-muted);
    }
    .install__actions {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--hqs-space-sm);
    }
    .install__yes,
    .install__later {
      min-height: var(--hqs-touch);
      padding: 0 var(--hqs-space-md);
      border-radius: var(--hqs-radius);
      font: inherit;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      transition:
        background-color var(--hqs-ease-state),
        transform var(--hqs-ease-state);
    }
    .install__yes:active,
    .install__later:active {
      transform: scale(0.98);
    }
    .install__yes:focus-visible,
    .install__later:focus-visible {
      outline: 3px solid var(--hqs-teal);
      outline-offset: 2px;
    }
    .install__yes {
      border: 1px solid transparent;
      background: var(--hqs-teal);
      color: var(--hqs-on-dark);
    }
    .install__yes:hover {
      background: var(--hqs-teal-dark);
    }
    .install__later {
      border: 1px solid var(--hqs-line);
      background: var(--hqs-bg);
      color: var(--hqs-text);
    }
    @keyframes surface-enter-down {
      from {
        opacity: 0;
        transform: translateY(-100%);
      }
    }
    @keyframes surface-enter-up {
      from {
        transform: translateY(24px);
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bar,
      .install {
        animation: none;
      }
      .bar__btn,
      .install__yes,
      .install__later {
        transition: none;
        transform: none;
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
