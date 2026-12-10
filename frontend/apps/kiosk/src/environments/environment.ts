/** Development: dev device key from backend application.yml; /api is proxied to :8080. */
export const environment = {
  production: false,
  apiBase: '/api/v1',
  deviceKey: 'dev-kiosk-1',
  deviceId: 'kiosk-1',
  /** Where tracker links live (the patient app); empty means the current origin. */
  trackerBaseUrl: 'http://localhost:4200',
  /** Seconds before the ticket screen returns to the welcome screen. */
  ticketReturnSeconds: 20,
  /** Seconds of inactivity before any other screen returns to the welcome screen. */
  idleReturnSeconds: 90,
  /** How often the kiosk polls a pending self-check-in payment (docs/spec/13). */
  paymentPollMs: 2000,
};
