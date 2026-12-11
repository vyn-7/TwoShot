import { test } from 'node:test';
import assert from 'node:assert/strict';

// Ensure the rate limiter's non-production skip path is active (no Upstash
// credentials in unit tests) and we're not seen as a Vercel production run.
delete process.env.VERCEL_ENV;

function mockRes() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('room/create rejects non-POST', async () => {
  const { default: handler } = await import('../api/room/create.js');
  const res = mockRes();
  await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('room/create rejects short passcode before touching storage', async () => {
  const { default: handler } = await import('../api/room/create.js');
  const res = mockRes();
  await handler({ method: 'POST', headers: {}, body: { passcode: 'abc' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /at least 4/);
});

test('room/create accepts omitted passcode as an open room', async () => {
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '[REDACTED]';
  globalThis.WebSocket ??= class { constructor() {} };
  let sent = null;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = typeof url === 'string' ? url : url?.url ?? '';
    if (u.includes('/rest/v1/rooms')) {
      sent = JSON.parse(opts.body);
      return new Response(JSON.stringify([]), { status: 201, headers: { 'Content-Type': 'application/json' } });
    }
    return realFetch(url, opts);
  };
  try {
    const { default: handler } = await import('../api/room/create.js');
    const res = mockRes();
    await handler({ method: 'POST', headers: {}, body: {} }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(sent.passcode_hash, 'open-room$v1');
    assert.equal(res.body.hasPasscode, false);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});

test('room/create returns 503 while Supabase is unconfigured', async () => {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const { default: handler } = await import('../api/room/create.js');
  const res = mockRes();
  await handler({ method: 'POST', headers: {}, body: { passcode: 'valid-pass' } }, res);
  assert.equal(res.statusCode, 503);
});

test('room/create returns ISO expiresAt matching the stored row', async () => {
  // Regression test: the 201 body once returned expiresAt as a millisecond
  // number while the rooms row stored an ISO string. Stub the PostgREST
  // fetch layer, capture the inserted row, and require both to agree.
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '[REDACTED]';
  // supabase-js builds its Realtime client at createClient() time and
  // requires a WebSocket constructor. Node 22 provides one natively
  // (see .nvmrc / engines); the fallback below is a no-op there.
  // This path only exercises PostgREST over fetch.
  globalThis.WebSocket ??= class {
    constructor() {}
  };
  let sent = null;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = typeof url === 'string' ? url : url?.url ?? '';
    if (u.includes('/rest/v1/rooms')) {
      sent = JSON.parse(opts.body);
      return new Response(JSON.stringify([]), {
        status: 201,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return realFetch(url, opts);
  };
  try {
    const { default: handler } = await import('../api/room/create.js');
    const res = mockRes();
    await handler({ method: 'POST', headers: {}, body: { passcode: 'valid-pass' } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(typeof res.body.expiresAt, 'string');
    assert.equal(res.body.expiresAt, sent.expires_at);
    assert.ok(!Number.isNaN(Date.parse(res.body.expiresAt)));
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});

test('room/join returns identical 403 for wrong passcode and full room', async () => {
  // Anti-oracle test: a distinct status/message on a full room would confirm
  // a guessed passcode was correct. Stub PostgREST: same row for the SELECT,
  // empty array from the claim UPDATE when the room is full.
  const { hashPasscode } = await import('../api/_lib/util.js');
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '[REDACTED]';
  // supabase-js builds its Realtime client at createClient() time and
  // requires a WebSocket constructor. Node 22 provides one natively
  // (see .nvmrc / engines); the fallback below is a no-op there.
  // This path only exercises PostgREST over fetch.
  globalThis.WebSocket ??= class {
    constructor() {}
  };
  const correct = hashPasscode('right-pass');
  const future = new Date(Date.now() + 3600e3).toISOString();
  let full = false;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = typeof url === 'string' ? url : url?.url ?? '';
    if (u.includes('/rest/v1/rooms')) {
      const method = opts?.method ?? url?.method ?? 'GET';
      if (method === 'PATCH') {
        return new Response(JSON.stringify(full ? [] : [{ id: 'ABC234' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(
        JSON.stringify({ passcode_hash: correct, expires_at: future, guest_joined: full }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return realFetch(url, opts);
  };
  try {
    const { default: handler } = await import('../api/room/join.js');
    const wrong = mockRes();
    await handler({ method: 'POST', headers: {}, body: { roomId: 'ABC234', passcode: 'wrong-pass' } }, wrong);
    full = true;
    const occupied = mockRes();
    await handler({ method: 'POST', headers: {}, body: { roomId: 'ABC234', passcode: 'right-pass' } }, occupied);
    assert.equal(wrong.statusCode, 403);
    assert.equal(occupied.statusCode, wrong.statusCode);
    assert.deepEqual(occupied.body, wrong.body);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});

test('room/join rejects malformed room codes', async () => {
  const { default: handler } = await import('../api/room/join.js');
  for (const roomId of ['bad-code!', '../etc/passwd', '', 'A'.repeat(20), null]) {
    const res = mockRes();
    await handler({ method: 'POST', headers: {}, body: { roomId, passcode: 'x' } }, res);
    assert.equal(res.statusCode, 400, `expected 400 for ${JSON.stringify(roomId)}`);
  }
});

test('room/join rejects oversized passcodes before storage work', async () => {
  const { default: handler } = await import('../api/room/join.js');
  const res = mockRes();
  await handler(
    { method: 'POST', headers: {}, body: { roomId: 'ABC234', passcode: 'x'.repeat(65) } },
    res
  );
  assert.equal(res.statusCode, 403);
  assert.match(res.body.error, /Incorrect passcode/);
});

test('room/authorize accepts the matching role token and rejects everything else', async () => {
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '[REDACTED]';
  globalThis.WebSocket ??= class {
    constructor() {}
  };
  const { hashToken } = await import('../api/_lib/util.js');
  const hostToken = 'host-token-value';
  const guestToken = 'guest-token-value';
  const future = new Date(Date.now() + 3600e3).toISOString();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = typeof url === 'string' ? url : url?.url ?? '';
    if (u.includes('/rest/v1/rooms')) {
      return new Response(
        JSON.stringify({
          expires_at: future,
          host_token: hashToken(hostToken),
          guest_token: hashToken(guestToken)
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return realFetch(url, opts);
  };
  try {
    const { default: handler } = await import('../api/room/authorize.js');

    const guest = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { roomId: 'ABC234', role: 'guest', token: guestToken } },
      guest
    );
    assert.equal(guest.statusCode, 200);
    assert.equal(guest.body.role, 'guest');

    const host = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { roomId: 'ABC234', role: 'host', token: hostToken } },
      host
    );
    assert.equal(host.statusCode, 200);

    const crossed = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { roomId: 'ABC234', role: 'host', token: guestToken } },
      crossed
    );
    assert.equal(crossed.statusCode, 403);

    const wrong = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { roomId: 'ABC234', role: 'guest', token: 'nope' } },
      wrong
    );
    assert.equal(wrong.statusCode, 403);
    assert.deepEqual(wrong.body, crossed.body);

    const badRole = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { roomId: 'ABC234', role: 'admin', token: guestToken } },
      badRole
    );
    assert.equal(badRole.statusCode, 400);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});

test('room/join rejects non-POST', async () => {
  const { default: handler } = await import('../api/room/join.js');
  const res = mockRes();
  await handler({ method: 'DELETE', headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('getClientIp ignores caller-controlled prefixes and prefers x-real-ip', async () => {
  const { getClientIp } = await import('../api/_lib/ratelimit.js');
  assert.equal(
    getClientIp({ headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.9' } }),
    '203.0.113.9'
  );
  assert.equal(
    getClientIp({
      headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.9', 'x-real-ip': '198.51.100.7' }
    }),
    '198.51.100.7'
  );
  assert.equal(getClientIp({ headers: {} }), 'unknown');
});

test('cleanup rejects non-GET', async () => {
  const { default: handler } = await import('../api/cleanup.js');
  const res = mockRes();
  await handler({ method: 'POST', headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('cleanup enforces CRON_SECRET bearer auth when configured', async () => {
  process.env.CRON_SECRET = 'test-secret';
  try {
    const { default: handler } = await import('../api/cleanup.js');
    const res = mockRes();
    await handler({ method: 'GET', headers: { authorization: 'Bearer wrong' } }, res);
    assert.equal(res.statusCode, 401);

    const res2 = mockRes();
    // Correct secret but no Supabase configured -> should get past auth.
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await handler({ method: 'GET', headers: { authorization: 'Bearer test-secret' } }, res2);
    assert.equal(res2.statusCode, 503);
  } finally {
    delete process.env.CRON_SECRET;
  }
});

test('room/start-capture rejects non-POST', async () => {
  const { default: handler } = await import('../api/room/start-capture.js');
  const res = mockRes();
  await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('room/start-capture rejects malformed room codes', async () => {
  const { default: handler } = await import('../api/room/start-capture.js');
  for (const roomId of ['bad-code!', '', null, '../etc/passwd']) {
    const res = mockRes();
    await handler({ method: 'POST', headers: {}, body: { roomId, hostToken: 'x' } }, res);
    assert.equal(res.statusCode, 400, `expected 400 for ${JSON.stringify(roomId)}`);
  }
});

test('start-capture fails closed on legacy rows without a host token', async () => {
  // No passcode fallback: a legacy row (host_token NULL) must deny even the
  // correct passcode; only the server-minted token authorizes.
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '[REDACTED]';
  // supabase-js builds its Realtime client at createClient() time and
  // requires a WebSocket constructor. Node 22 provides one natively
  // (see .nvmrc / engines); the fallback below is a no-op there.
  // This path only exercises PostgREST over fetch.
  globalThis.WebSocket ??= class {
    constructor() {}
  };
  const { generateToken } = await import('../api/_lib/util.js');
  const future = new Date(Date.now() + 3600e3).toISOString();
  let hostToken = null;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = typeof url === 'string' ? url : url?.url ?? '';
    if (u.includes('/rest/v1/rooms')) {
      const method = opts?.method ?? url?.method ?? 'GET';
      if (method === 'PATCH') {
        return new Response(JSON.stringify([{ id: 'ABC234' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(
        JSON.stringify({
          passcode_hash: 'scrypt$00$00',
          expires_at: future,
          host_joined: true,
          guest_joined: true,
          capture_starts_at: null,
          host_token: hostToken
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return realFetch(url, opts);
  };
  try {
    const { default: handler } = await import('../api/room/start-capture.js');
    const legacy = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { roomId: 'ABC234', passcode: 'right-pass', hostToken: null } },
      legacy
    );
    assert.equal(legacy.statusCode, 403);
    assert.match(legacy.body.error, /Only the host/);

    hostToken = generateToken();
    const authed = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { roomId: 'ABC234', hostToken } },
      authed
    );
    assert.equal(authed.statusCode, 200);
    assert.ok(Number.isFinite(authed.body.startAt));
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});
