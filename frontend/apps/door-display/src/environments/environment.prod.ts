/**
 * Production build served by nginx under /door/. The device key is the dev key until the device
 * registry (API-A06) provisions real keys; nginx proxies /api/ to qms-core on the same origin.
 */
export const environment = {
  production: true,
  apiBase: '/api/v1',
  deviceKey: 'dev-door-1',
  deviceId: 'door-1',
  servicePointId: 'ORT-R3',
  pollIntervalMs: 5000,
};
