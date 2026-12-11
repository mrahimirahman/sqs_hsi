import { inject, provideAppInitializer, Provider, EnvironmentProviders } from '@angular/core';
import { DeviceDisplaysApi } from './device.api';

/** How often a kiosk, TV or door display reports itself (API-D09); the registry shows it online for 90 s after. */
export const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Starts the device heartbeat at bootstrap: one call at once, then every minute, each carrying the app version and
 * the time this page was opened. Failures are swallowed — a display must never break because the registry is down.
 * Only apps configured with a device key (kiosk, TV, door) should add this provider.
 */
export function provideDeviceHeartbeat(version: string): EnvironmentProviders | Provider {
  return provideAppInitializer(() => {
    const api = inject(DeviceDisplaysApi);
    if (!api.hasDeviceKey()) return;
    const onlineSince = new Date().toISOString();
    const errors: string[] = [];
    const beat = () => {
      void api.heartbeat({ version, online_since: onlineSince, errors: errors.splice(0) }).catch(() => undefined);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('error', (e) => {
        if (errors.length < 10) errors.push(String(e.message ?? 'error').slice(0, 120));
      });
      window.setInterval(beat, HEARTBEAT_INTERVAL_MS);
    }
    beat();
  });
}
