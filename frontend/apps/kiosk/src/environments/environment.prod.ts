/**
 * Production build served by nginx under /kiosk/. The device key is the dev key until the device
 * registry (API-A06) provisions real keys; nginx proxies /api/ to qms-core on the same origin, so
 * tracker links use the current origin.
 */
export const environment = {
  production: true,
  apiBase: '/api/v1',
  deviceKey: 'dev-kiosk-1',
  deviceId: 'kiosk-1',
  trackerBaseUrl: '',
  ticketReturnSeconds: 20,
  idleReturnSeconds: 90,
  paymentPollMs: 2000,
};
