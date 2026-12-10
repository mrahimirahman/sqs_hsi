/** Production: nginx serves the app under /patient/ and proxies /api/ to qms-core. */
export const environment = {
  production: true,
  apiBase: '/api/v1',
};
