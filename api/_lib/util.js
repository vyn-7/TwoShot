import crypto from 'node:crypto';

const ROOM_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_ID_LENGTH = 6;
export const MIN_PASSCODE_LENGTH = 4;
export const MAX_PASSCODE_LENGTH = 64;
export const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

export function generateRoomId(len = ROOM_ID_LENGTH) {
  const bytes = crypto.randomBytes(len);
  let id = '';
  for (let i = 0; i < len; i++) {
    id += ROOM_ID_ALPHABET[bytes[i] % ROOM_ID_ALPHABET.length];
  }
  return id;
}

// Sentinel stored in passcode_hash for rooms created without a passcode.
// Such rooms are open: anyone with the room code may claim the guest slot.
// The code itself is the capability, same as before for passcode rooms
// once the passcode check passes.
export const OPEN_ROOM_HASH = 'open-room$v1';

export function isOpenRoomHash(stored) {
  return stored === OPEN_ROOM_HASH;
}

export function validatePasscode(passcode) {
  // Optional: omitted, null, or blank means an open room. A provided
  // passcode must still meet length bounds.
  if (passcode === undefined || passcode === null || passcode === '') return null;
  if (typeof passcode !== 'string') return 'Passcode must be text.';
  if (passcode.length < MIN_PASSCODE_LENGTH) {
    return `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters.`;
  }
  if (passcode.length > MAX_PASSCODE_LENGTH) {
    return `Passcode must be at most ${MAX_PASSCODE_LENGTH} characters.`;
  }
  return null;
}

export function normalizePasscode(passcode) {
  return typeof passcode === 'string' ? passcode : '';
}

// Passcodes and role tokens are stored server-side, and the rooms row is
// readable by the browsers that hold the anon key. A leaked scrypt hash of a
// short spoken passcode is cheap to crack offline, so production hashes use
// HMAC-SHA256 with a server-only pepper. The pepper reuses the service-role
// key when no dedicated PASSCODE_PEPPER is configured; scrypt remains as the
// local/test fallback and as verification support for already-issued rows.
function passcodePepper() {
  return process.env.PASSCODE_PEPPER || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

export function hashPasscode(passcode) {
  const pepper = passcodePepper();
  if (pepper) {
    const digest = crypto.createHmac('sha256', pepper).update(passcode).digest('hex');
    return `hmac-sha256$${digest}`;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .scryptSync(passcode, salt, 32, { N: 16384, r: 8, p: 1 })
    .toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyScrypt(passcode, stored) {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expected] = parts;
  const actual = crypto.scryptSync(passcode, salt, 32, { N: 16384, r: 8, p: 1 });
  const expectedBuf = Buffer.from(expected, 'hex');
  if (expectedBuf.length !== actual.length) return false;
  return crypto.timingSafeEqual(actual, expectedBuf);
}

export function verifyPasscode(passcode, stored) {
  if (typeof stored !== 'string') return false;
  // Open rooms never compare a passcode.
  if (stored === OPEN_ROOM_HASH) return true;
  if (typeof passcode !== 'string') return false;
  // Never run the KDF for oversized input: the join endpoint is anonymous.
  if (passcode.length > MAX_PASSCODE_LENGTH) return false;

  if (stored.startsWith('hmac-sha256$')) {
    const pepper = passcodePepper();
    if (!pepper) return false;
    const expected = Buffer.from(stored.slice('hmac-sha256$'.length), 'hex');
    const actual = crypto.createHmac('sha256', pepper).update(passcode).digest();
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }
  return verifyScrypt(passcode, stored);
}

// Opaque role tokens (host/guest) issued at create/join time. Only their
// SHA-256 digest is stored: the raw token is returned once to the browser
// and never appears in a Realtime row payload. Verification stays in
// constant time. Raw legacy rows still verify until their 2h TTL expires.
export function generateToken() {
  return crypto.randomUUID();
}

export function hashToken(token) {
  return `sha256$${crypto.createHash('sha256').update(token).digest('hex')}`;
}

export function verifyToken(provided, stored) {
  if (typeof provided !== 'string' || typeof stored !== 'string') return false;
  if (provided.length > 256 || stored.length > 256) return false;

  if (stored.startsWith('sha256$')) {
    const expected = Buffer.from(stored.slice('sha256$'.length), 'hex');
    const actual = crypto.createHash('sha256').update(provided).digest();
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }

  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

// Per-browser rate-limit identity (Phase 10). The browser mints a random
// ID (see src/browser-id.js) and sends it as `fp`. It carries no device
// signal, so validation is just a shape check — malformed values fall back
// to IP-only keys rather than failing the request.
export function sanitizeBrowserId(fp) {
  if (typeof fp !== 'string') return null;
  const v = fp.trim();
  return /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null;
}

export function roomExpiry(now = Date.now()) {
  return now + ROOM_TTL_MS;
}

export function isExpired(expiresAt, now = Date.now()) {
  return typeof expiresAt !== 'number' || now >= expiresAt;
}
