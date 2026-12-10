/**
 * Development: dev device key of the seed (V2__seed_hsi.sql); /api is proxied to :8080.
 * Query-string overrides for demos: `?sp=ORT-R4&key=dev-door-1&device=door-1&poll=5&lang=en`.
 */
export const environment = {
  production: false,
  apiBase: '/api/v1',
  deviceKey: 'dev-door-1',
  deviceId: 'door-1',
  /** Service point this door belongs to (Room 3, orthopaedic clinic). */
  servicePointId: 'ORT-R3',
  /** Snapshot refresh interval while the event stream is down (NFR-03: <= 10 s on polling). */
  pollIntervalMs: 5000,
};
