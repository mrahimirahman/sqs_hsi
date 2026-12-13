/**
 * Production build served by nginx under /kiosk/. It carries no device key: IT provisions each kiosk once
 * by opening /kiosk/?key=<key from the device registry, API-A06>; the key is kept on the device (see
 * rememberDeviceKey). nginx proxies /api/ to qms-core on the same origin, so tracker links use the current origin.
 */
export const environment = {
  production: true,
  apiBase: '/api/v1',
  deviceKey: '',
  deviceId: 'kiosk-1',
  trackerBaseUrl: '',
  ticketReturnSeconds: 20,
  idleReturnSeconds: 90,
  paymentPollMs: 2000,
};
