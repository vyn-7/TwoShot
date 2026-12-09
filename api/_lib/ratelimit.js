// Credentials are read lazily (not at module load) so tests can set env
// vars before importing, and serverless instances always see current values.
function upstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

export const RATE_LIMITS = {
  'room/create': { limit: 5, windowSec: 60 * 60 },
  'room/join': { limit: 20, windowSec: 15 * 60 },
  'room/authorize': { limit: 120, windowSec: 15 * 60 },
  'room/start-capture': { limit: 10, windowSec: 15 * 60 },
  cleanup: { limit: 10, windowSec: 60 * 60 }
};

function configured() {
  return Boolean(upstashConfig());
}

// Vercel sits in front of the function, so the trustworthy client address is
// the one its edge appended (the last XFF entry), not a value the caller can
// put at the front of the header. x-real-ip is preferred when present.
export function getClientIp(req) {
  const real = req.headers?.['x-real-ip'];
  if (typeof real === 'string' && real.trim()) {
    return real.trim().slice(0, 64);
  }
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    const parts = fwd.split(',').map((part) => part.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1].slice(0, 64);
  }
  return 'unknown';
}

export async function rateLimit(bucket, identifier) {
  if (!configured()) {
    if (process.env.VERCEL_ENV === 'production') {
      return { ok: false, status: 503, error: 'Rate limiter not configured.' };
    }
    console.warn(
      `[ratelimit] Upstash env vars missing — skipping limit for "${bucket}" (non-production only).`
    );
    return { ok: true };
  }

  const config = RATE_LIMITS[bucket];
  if (!config) return { ok: true };
  const { limit, windowSec } = config;

  const key = `rl:${bucket}:${String(identifier).slice(0, 160)}`;
  const cfg = upstashConfig();
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(windowSec), 'NX']
      ])
    });
    if (!res.ok) throw new Error(`Upstash responded ${res.status}`);
    const results = await res.json();
    const count = parseInt(results?.[0]?.result ?? '0', 10);
    if (count > limit) {
      return { ok: false, status: 429, error: 'Too many requests. Try again later.' };
    }
    return { ok: true, remaining: Math.max(0, limit - count) };
  } catch (err) {
    console.error('[ratelimit] Upstash error:', err.message);
    if (process.env.VERCEL_ENV === 'production') {
      return { ok: false, status: 503, error: 'Rate limiter unavailable.' };
    }
    return { ok: true };
  }
}
