import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sanitizeBrowserId } from '../api/_lib/util.js';

// Run the limiter against a stubbed Upstash REST API so we can assert the
// exact Redis key, including the per-browser segment.
process.env.UPSTASH_REDIS_REST_URL = 'https://test.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
delete process.env.VERCEL_ENV;

let lastKey = null;
let nextCount = '1';
globalThis.fetch = async (_url, opts) => {
  lastKey = JSON.parse(opts.body)[0][1];
  return { ok: true, json: async () => [{ result: nextCount }, { result: 'OK' }] };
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

test('rateLimit mixes the browser ID into the Redis key', async () => {
  const { rateLimit } = await import('../api/_lib/ratelimit.js');
  nextCount = '1';
  const res = await rateLimit('room/create', '1.2.3.4:fp-abc-123_XYZ');
  assert.equal(res.ok, true);
  assert.equal(lastKey, 'rl:room/create:1.2.3.4:fp-abc-123_XYZ');
});

test('rateLimit rejects over-limit counts with 429', async () => {
  const { rateLimit } = await import('../api/_lib/ratelimit.js');
  nextCount = '99';
  const res = await rateLimit('room/create', '1.2.3.4:somebrowserid123');
  assert.equal(res.ok, false);
  assert.equal(res.status, 429);
  nextCount = '1';
});
