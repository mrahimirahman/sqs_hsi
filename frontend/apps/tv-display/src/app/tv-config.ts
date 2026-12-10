import { InjectionToken } from '@angular/core';
import { Lang } from '@hqs/i18n';
import { environment } from '../environments/environment';

/** Runtime configuration of one TV: the environment file with query-string overrides for demos. */
export interface TvConfig {
  apiBase: string;
  /** Device registry id, e.g. `tv-1`; the backend derives the stations from it. */
  deviceId: string;
  /** Sent as `X-Device-Key`. */
  deviceKey: string;
  /** Snapshot interval while the stream is down. */
  pollIntervalMs: number;
  /** Forces the primary language (`?lang=en`); BM by default. */
  lang?: Lang;
}

/**
 * `?device=tv-2&key=dev-tv-2` points the TV at another seed device, `?poll=10` changes the
 * polling interval (seconds) and `?lang=en` swaps the primary and secondary labels.
 */
export function resolveTvConfig(search = currentSearch()): TvConfig {
  const query = new URLSearchParams(search);
  const poll = Number(query.get('poll'));
  const lang = query.get('lang');
  return {
    apiBase: environment.apiBase,
    deviceId: query.get('device') || environment.deviceId,
    deviceKey: query.get('key') || environment.deviceKey,
    pollIntervalMs:
      Number.isFinite(poll) && poll > 0
        ? Math.round(poll * 1000)
        : environment.pollIntervalMs,
    lang: lang === 'en' || lang === 'ms' ? lang : undefined,
  };
}

export const TV_CONFIG = new InjectionToken<TvConfig>('TV_CONFIG', {
  providedIn: 'root',
  factory: () => resolveTvConfig(),
});

function currentSearch(): string {
  return typeof location === 'undefined' ? '' : location.search;
}
