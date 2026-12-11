/* Deployment configuration. Load before script.js; no build step is required. */
window.DNS_ATLAS_CONFIG = Object.freeze({
  mode: 'demo',
  apiBaseUrl: '', // Empty means the same origin. Example: 'http://127.0.0.1:5000'.
  requestTimeoutMs: 10000,
  ...(window.DNS_ATLAS_CONFIG || {}),
});
