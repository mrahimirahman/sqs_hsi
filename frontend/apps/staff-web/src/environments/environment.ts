/** Development: the dev server proxies `/api` to the backend on :8080 (proxy.conf.json). */
export const environment = {
  production: false,
  apiBase: '/api/v1',
  /** Queue re-fetch interval while the staff stream is down. */
  pollIntervalMs: 5000,
  /** MAX_CALLS of docs/spec/02 §2 (shown as "x/3" on the call panel). */
  maxCalls: 3,
  /** Dev-login defaults that match the seed (V2__seed_hsi.sql). */
  login: {
    username: 'drsiti',
    roles: ['CLINIC'],
    stationIds: 'CLN-ORT',
    location: 'ORT-R3',
  },
  pharmacyStation: 'PHM-OP',
  /** Blood lab station of the lab console (`/lab`, V16). */
  labStation: 'LAB-01',
  /**
   * Seeded service points per station. The staff API does not list service points yet, so the
   * switchers offer these as suggestions; any id may still be typed.
   */
  servicePoints: {
    // Main registration: series A on C1–C4, B on C5–C7, C (priority groups) on C8–C10.
    'REG-01': ['REG-C1', 'REG-C2', 'REG-C3', 'REG-C4', 'REG-C5', 'REG-C6', 'REG-C7', 'REG-C8', 'REG-C9', 'REG-C10'],
    'LAB-01': ['LAB-C1', 'LAB-C2', 'LAB-C3', 'LAB-C4', 'LAB-C5', 'LAB-C6'],
    'CLN-ORT': ['ORT-R1', 'ORT-R2', 'ORT-R3', 'ORT-R4', 'ORT-R5'],
    'CLN-MED': ['MED-R1', 'MED-R2', 'MED-R3', 'MED-R4', 'MED-R5', 'MED-R6', 'MED-R7', 'MED-R8'],
    'CLN-EYE': ['EYE-R1', 'EYE-R2', 'EYE-R3', 'EYE-R4'],
    'CLN-OG': ['OG-R1', 'OG-R2', 'OG-R3', 'OG-R4'],
    'BIL-01': ['BIL-C1', 'BIL-C2', 'BIL-C3'],
    'PHM-OP': ['PHM-C1', 'PHM-C2', 'PHM-C3', 'PHM-C4'],
  } as Record<string, string[]>,
};
