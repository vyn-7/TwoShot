import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sanitizeBrowserId } from '../api/_lib/util.js';

// Run the limiter against a stubbed Supabase RPC so we can assert the exact
// rate-limit key, including the per-browser segment. The limiter now lives in
// Postgres (`consume_rate_limit` RPC via the service-role client) — there is
// no Upstash/Redis dependency anymore.
process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
delete process.env.VERCEL_ENV;

// supabase-js needs a WebSocket impl in Node <22+ws; provide a stub.
// The DB client is created lazily by getServiceClient(), so we stub fetch
// before importing ratelimit.js and capture the RPC payload.
globalThis.WebSocket = class {
  constructor() { this.readyState = 1; }
  addEventListener() {}
  removeEventListener() {}
  close() {}
  send() {}
};

let lastRpc = null;
let nextCount = 1;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('/rpc/consume_rate_limit')) {
    lastRpc = JSON.parse(opts.body);
    return new Response(JSON.stringify(nextCount), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  return realFetch(url, opts);
};

test('sanitizeBrowserId accepts random IDs and rejects anything else', () => {
  const uuid = randomUUID();
  assert.equal(sanitizeBrowserId(uuid), uuid);
  assert.equal(sanitizeBrowserId('  fp-abc_123-XYZ7890  '), 'fp-abc_123-XYZ7890');
  assert.equal(sanitizeBrowserId(null), null);
  assert.equal(sanitizeBrowserId(undefined), null);
  assert.equal(sanitizeBrowserId('short'), null);
  assert.equal(sanitizeBrowserId('x'.repeat(65)), null);
  assert.equal(sanitizeBrowserId('../etc/passwd'), null);
  assert.equal(sanitizeBrowserId('has space in it!!'), null);
  assert.equal(sanitizeBrowserId(12345), null);
});

test('rateLimit mixes the browser ID into the limiter key', async () => {
  const { rateLimit } = await import('../api/_lib/ratelimit.js');
  nextCount = 1;
  const res = await rateLimit('room/create', '1.2.3.4:fp-abc-123_XYZ');
  assert.equal(res.ok, true);
  assert.equal(lastRpc.p_key, 'rl:room/create:1.2.3.4:fp-abc-123_XYZ');
  assert.equal(lastRpc.p_limit, 5);
  assert.equal(lastRpc.p_window_sec, 3600);
});

test('rateLimit rejects over-limit counts with 429', async () => {
  const { rateLimit } = await import('../api/_lib/ratelimit.js');
  nextCount = 99;
  const res = await rateLimit('room/create', '1.2.3.4:somebrowserid123');
  assert.equal(res.ok, false);
  assert.equal(res.status, 429);
  nextCount = 1;
});
