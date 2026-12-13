import { rememberDeviceKey } from '@hqs/api';
import { InjectionToken } from '@angular/core';
import { Lang } from '@hqs/i18n';
import { environment } from '../environments/environment';
import { VoiceLang } from './audio/phrase';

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
  /**
   * Voice announcements: `?audio=off` mutes this TV, `?audio=on` turns sound on even if the
   * "no sound" choice was remembered; unset follows the remembered choice (on by default).
   */
  audio?: 'on' | 'off';
  /** Announcement languages in order: `?voice=ms`, `?voice=en`, `?voice=both` (BM then EN, default). */
  voice?: VoiceLang[];
}

/**
 * `?device=tv-2&key=dev-tv-2` points the TV at another seed device, `?poll=10` changes the
 * polling interval (seconds), `?lang=en` swaps the primary and secondary labels, and
 * `?audio=off` / `?voice=en` set the voice announcements.
 */
export function resolveTvConfig(search = currentSearch()): TvConfig {
  const query = new URLSearchParams(search);
  const poll = Number(query.get('poll'));
  const lang = query.get('lang');
  return {
    apiBase: environment.apiBase,
    deviceId: query.get('device') || environment.deviceId,
    deviceKey: rememberDeviceKey(query.get('key'), environment.deviceKey),
    pollIntervalMs:
      Number.isFinite(poll) && poll > 0
        ? Math.round(poll * 1000)
        : environment.pollIntervalMs,
    lang: lang === 'en' || lang === 'ms' ? lang : undefined,
    audio: parseAudio(query.get('audio')),
    voice: parseVoice(query.get('voice')),
  };
}

function parseAudio(value: string | null): 'on' | 'off' | undefined {
  const v = (value ?? '').toLowerCase();
  if (['off', '0', 'false', 'no'].includes(v)) return 'off';
  if (['on', '1', 'true', 'yes'].includes(v)) return 'on';
  return undefined;
}

/** `ms`, `bm`, `en`, `both`, or an explicit order such as `en,ms`; BM then EN by default. */
export function parseVoice(value: string | null): VoiceLang[] {
  const v = (value ?? '').toLowerCase().trim();
  if (!v || v === 'both' || v === 'all') return ['ms', 'en'];
  const langs = v
    .split(/[,+\s-]+/)
    .map((part) => (part === 'bm' || part === 'my' ? 'ms' : part))
    .filter((part): part is VoiceLang => part === 'ms' || part === 'en');
  const unique = [...new Set(langs)];
  return unique.length ? unique : ['ms', 'en'];
}

export const TV_CONFIG = new InjectionToken<TvConfig>('TV_CONFIG', {
  providedIn: 'root',
  factory: () => resolveTvConfig(),
});

function currentSearch(): string {
  return typeof location === 'undefined' ? '' : location.search;
}
