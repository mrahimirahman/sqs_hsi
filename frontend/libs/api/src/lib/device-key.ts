/** Where a kiosk, TV or door display keeps its provisioned device key (per browser profile on that device). */
export const DEVICE_KEY_STORAGE = 'hqs.device.key';

/**
 * The device key for API calls (X-Device-Key). IT provisions a device once by opening its app with `?key=<key>`
 * (from the device registry, API-A06): the key is stored on the device and removed from the address bar at once, so
 * it does not stay in history, bookmarks or screenshots. Later visits read the stored key. Production bundles carry no
 * key; `fallback` is the development key of a dev build only.
 */
export function rememberDeviceKey(fromUrl: string | null, fallback = ''): string {
  const key = (fromUrl ?? '').trim();
  if (key) {
    try {
      localStorage.setItem(DEVICE_KEY_STORAGE, key);
    } catch {
      /* storage blocked: the key still works for this page load */
    }
    stripKeyFromUrl();
    return key;
  }
  try {
    const stored = localStorage.getItem(DEVICE_KEY_STORAGE);
    if (stored) return stored;
  } catch {
    /* storage blocked */
  }
  return fallback;
}

function stripKeyFromUrl(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('key')) return;
    url.searchParams.delete('key');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    /* not a browser location (tests) */
  }
}
