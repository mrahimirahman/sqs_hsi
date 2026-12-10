/**
 * Production build served by nginx under /tv/. The device key is the dev key until the device
 * registry (API-A06) provisions real keys; nginx proxies /api/ to qms-core on the same origin.
 */
export const environment = {
  production: true,
  apiBase: '/api/v1',
  deviceKey: 'dev-tv-1',
  deviceId: 'tv-1',
  pollIntervalMs: 5000,
};
