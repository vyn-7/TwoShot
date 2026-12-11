import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateRoomId,
  generateToken,
  hashPasscode,
  hashToken,
  verifyPasscode,
  verifyToken,
  validatePasscode,
  isExpired,
  roomExpiry,
  timingSafeEqualString,
  ROOM_ID_LENGTH
} from '../api/_lib/util.js';

// Scrypt-format tests below assume the HMAC pepper path is off; the pepper
// test enables it explicitly and restores the environment afterwards.
delete process.env.PASSCODE_PEPPER;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

test('generateRoomId returns correct length from the safe alphabet', () => {
  for (let i = 0; i < 50; i++) {
    const id = generateRoomId();
    assert.equal(id.length, ROOM_ID_LENGTH);
    assert.match(id, /^[A-HJ-NP-Z2-9]+$/);
  }
});

test('generateRoomId avoids ambiguous characters (0/O/1/I/L)', () => {
  for (let i = 0; i < 200; i++) {
    const id = generateRoomId(32);
    assert.doesNotMatch(id, /[01OIL]/);
  }
});

test('hashPasscode produces salted scrypt hash that verifies', () => {
  const hash = hashPasscode('hunter2');
  assert.match(hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.ok(verifyPasscode('hunter2', hash));
});

test('verifyPasscode rejects wrong passcode', () => {
  const hash = hashPasscode('correct-horse');
  assert.equal(verifyPasscode('wrong', hash), false);
});

test('verifyPasscode rejects malformed stored hashes', () => {
  assert.equal(verifyPasscode('x', ''), false);
  assert.equal(verifyPasscode('x', 'garbage'), false);
  assert.equal(verifyPasscode('x', 'md5$aa$bb'), false);
  assert.equal(verifyPasscode('x', null), false);
  assert.equal(verifyPasscode('x', undefined), false);
});

test('hashPasscode uses a unique salt each call when no pepper is configured', () => {
  const prevPepper = process.env.PASSCODE_PEPPER;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.PASSCODE_PEPPER;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const a = hashPasscode('same');
    const b = hashPasscode('same');
    assert.match(a, /^scrypt\$/);
    assert.notEqual(a, b);
  } finally {
    if (prevPepper !== undefined) process.env.PASSCODE_PEPPER = prevPepper;
    if (prevService !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
  }
});

test('hashPasscode uses a server-peppered HMAC when a pepper is available', () => {
  const prevPepper = process.env.PASSCODE_PEPPER;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.PASSCODE_PEPPER = 'test-pepper';
  try {
    const hash = hashPasscode('hunter2');
    assert.match(hash, /^hmac-sha256\$[0-9a-f]{64}$/);
    assert.ok(verifyPasscode('hunter2', hash));
    assert.equal(verifyPasscode('wrong', hash), false);
    // A different pepper must not verify the digest.
    process.env.PASSCODE_PEPPER = 'other-pepper';
    assert.equal(verifyPasscode('hunter2', hash), false);
  } finally {
    if (prevPepper === undefined) delete process.env.PASSCODE_PEPPER;
    else process.env.PASSCODE_PEPPER = prevPepper;
    if (prevService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
  }
});

test('verifyPasscode rejects oversized input before hashing', () => {
  const hash = hashPasscode('hunter2');
  assert.equal(verifyPasscode('x'.repeat(65), hash), false);
});

test('validatePasscode enforces length bounds, blank means open room', () => {
  assert.ok(validatePasscode('abc')); // too short
  assert.equal(validatePasscode(''), null); // open room
  assert.equal(validatePasscode(null), null); // open room
  assert.equal(validatePasscode(undefined), null); // open room
  assert.ok(validatePasscode(12345));
  assert.ok(validatePasscode('x'.repeat(65))); // too long
  assert.equal(validatePasscode('abcd'), null);
  assert.equal(validatePasscode('a'.repeat(64)), null);
});

test('isExpired handles missing/malformed expiresAt as expired', () => {
  assert.equal(isExpired(undefined), true);
  assert.equal(isExpired(null), true);
  assert.equal(isExpired('not-a-number'), true);
  assert.equal(isExpired(Date.now() - 1000), true);
  assert.equal(isExpired(Date.now() + 60000), false);
});

test('roomExpiry is now + TTL', () => {
  const now = Date.now();
  const exp = roomExpiry(now);
  assert.equal(exp - now, 2 * 60 * 60 * 1000);
});

test('generateToken mints unique opaque tokens', () => {
  const a = generateToken();
  const b = generateToken();
  assert.equal(typeof a, 'string');
  assert.ok(a.length > 0);
  assert.notEqual(a, b);
});

test('verifyToken accepts the exact token and rejects anything else', () => {
  const stored = generateToken();
  assert.equal(verifyToken(stored, stored), true);
  assert.equal(verifyToken(generateToken(), stored), false);
  assert.equal(verifyToken('', stored), false);
  assert.equal(verifyToken(null, stored), false);
  assert.equal(verifyToken(undefined, stored), false);
  assert.equal(verifyToken(12345, stored), false);
  assert.equal(verifyToken(stored, null), false);
});

test('hashToken stores a digest that verifies only the raw token', () => {
  const token = generateToken();
  const stored = hashToken(token);
  assert.match(stored, /^sha256\$[0-9a-f]{64}$/);
  assert.equal(verifyToken(token, stored), true);
  assert.equal(verifyToken(generateToken(), stored), false);
  assert.equal(verifyToken(token.slice(0, -1), stored), false);
});

test('timingSafeEqualString compares strings and tolerates null', () => {
  assert.equal(timingSafeEqualString('Bearer abc', 'Bearer abc'), true);
  assert.equal(timingSafeEqualString('Bearer abc', 'Bearer abd'), false);
  assert.equal(timingSafeEqualString('short', 'longer'), false);
  assert.equal(timingSafeEqualString(null, 'x'), false);
  assert.equal(timingSafeEqualString('x', undefined), false);
});
