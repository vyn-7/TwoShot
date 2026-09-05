// Per-browser identity for rate limiting (Phase 10).
//
// A random ID minted once per browser (localStorage) and sent with mutating
// API calls. The server mixes it into the rate-limit key, so one IP with
// many browsers (or one browser hammering from a shared NAT) is limited
// per browser, not just per IP. This is NOT a tracking fingerprint: it is
// a random value with no device signal, never sent anywhere except our own
// rate-limited endpoints, and the server falls back to IP-only keys when
// it is missing or malformed (private mode, old clients).

const STORAGE_KEY = 'photobooth:fp';

export function getBrowserId() {
  try {
    let id = localStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(STORAGE_KEY, id);
    }
    return id;
  } catch {
    // Storage unavailable (private mode) — caller sends nothing and the
    // server limits by IP alone.
    return null;
  }
}
