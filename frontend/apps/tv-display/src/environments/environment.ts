/**
 * Development: dev device key of the seed (V2__seed_hsi.sql); /api is proxied to :8080.
 * Query-string overrides for demos: `?device=tv-2&key=dev-tv-2&poll=5&lang=en`.
 */
export const environment = {
  production: false,
  apiBase: '/api/v1',
  deviceKey: 'dev-tv-1',
  deviceId: 'tv-1',
  /** Snapshot refresh interval while the event stream is down (NFR-03: <= 10 s on polling). */
  pollIntervalMs: 5000,
};
