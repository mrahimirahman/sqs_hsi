import { rememberDeviceKey } from '@hqs/api';
import { InjectionToken } from '@angular/core';
import { Lang } from '@hqs/i18n';
import { environment } from '../environments/environment';

/** Runtime configuration of one door panel: the environment file with query-string overrides. */
export interface DoorConfig {
  apiBase: string;
  /** Device registry id, e.g. `door-1`. */
  deviceId: string;
  /** Sent as `X-Device-Key`. */
  deviceKey: string;
  /** Service point whose door this is, e.g. `ORT-R3`. */
  servicePointId: string;
  /** Snapshot interval while the stream is down. */
  pollIntervalMs: number;
  /** Forces the primary language (`?lang=en`); BM by default. */
  lang?: Lang;
}

/**
 * `?sp=ORT-R4` shows another room, `?key=...&device=...` another seed device, `?poll=10` changes
 * the polling interval (seconds) and `?lang=en` swaps the primary and secondary labels.
 */
export function resolveDoorConfig(search = currentSearch()): DoorConfig {
  const query = new URLSearchParams(search);
  const poll = Number(query.get('poll'));
  const lang = query.get('lang');
  return {
    apiBase: environment.apiBase,
    deviceId: query.get('device') || environment.deviceId,
    deviceKey: rememberDeviceKey(query.get('key'), environment.deviceKey),
    servicePointId: query.get('sp') || environment.servicePointId,
    pollIntervalMs:
      Number.isFinite(poll) && poll > 0
        ? Math.round(poll * 1000)
        : environment.pollIntervalMs,
    lang: lang === 'en' || lang === 'ms' ? lang : undefined,
  };
}

export const DOOR_CONFIG = new InjectionToken<DoorConfig>('DOOR_CONFIG', {
  providedIn: 'root',
  factory: () => resolveDoorConfig(),
});

function currentSearch(): string {
  return typeof location === 'undefined' ? '' : location.search;
}
