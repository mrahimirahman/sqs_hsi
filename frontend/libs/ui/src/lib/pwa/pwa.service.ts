import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs/operators';

/** Chrome's install prompt event (not in lib.dom). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INSTALL_DISMISSED_KEY = 'hqs.install.dismissed';
const UPDATE_CHECK_MS = 30 * 60_000;

/**
 * One place for the installable-app behaviour every HQS app shares: a new version waiting
 * (`updateReady`), the browser's install prompt (`canInstall` / `install()`), standalone mode
 * (`installed`) and the network state (`online`). Kiosks and displays stay open for days, so the
 * service worker is asked for updates every 30 minutes and an unrecoverable state reloads.
 */
@Injectable({ providedIn: 'root' })
export class PwaService {
  private readonly updates = inject(SwUpdate, { optional: true });

  readonly updateReady = signal(false);
  readonly canInstall = signal(false);
  readonly installed = signal(false);
  readonly online = signal(true);

  private installEvent: BeforeInstallPromptEvent | null = null;

  constructor() {
    if (typeof window === 'undefined') return;
    this.online.set(navigator.onLine);
    this.installed.set(window.matchMedia?.('(display-mode: standalone)').matches ?? false);
    window.addEventListener('online', () => this.online.set(true));
    window.addEventListener('offline', () => this.online.set(false));
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installEvent = e as BeforeInstallPromptEvent;
      if (!this.installDismissed()) this.canInstall.set(true);
    });
    window.addEventListener('appinstalled', () => {
      this.installed.set(true);
      this.canInstall.set(false);
      this.installEvent = null;
    });
    if (this.updates?.isEnabled) {
      this.updates.versionUpdates
        .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
        .subscribe(() => this.updateReady.set(true));
      this.updates.unrecoverable.subscribe(() => window.location.reload());
      window.setInterval(() => void this.updates?.checkForUpdate().catch(() => undefined), UPDATE_CHECK_MS);
    }
  }

  /** Activate the waiting version and reload. */
  async reload(): Promise<void> {
    try {
      await this.updates?.activateUpdate();
    } finally {
      window.location.reload();
    }
  }

  /** Show the browser's install dialog; resolves true when the person accepted. */
  async install(): Promise<boolean> {
    const ev = this.installEvent;
    if (!ev) return false;
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'accepted') {
      this.installed.set(true);
    }
    this.canInstall.set(false);
    this.installEvent = null;
    return outcome === 'accepted';
  }

  /** "Nanti": hide the banner on this device (browser storage is a convenience only). */
  dismissInstall(): void {
    this.canInstall.set(false);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, new Date().toISOString());
    } catch {
      // private mode or blocked storage: the banner simply returns next time
    }
  }

  private installDismissed(): boolean {
    try {
      return localStorage.getItem(INSTALL_DISMISSED_KEY) !== null;
    } catch {
      return false;
    }
  }
}
