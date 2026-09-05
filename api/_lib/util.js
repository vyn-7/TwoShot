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

export function validatePasscode(passcode) {
  if (typeof passcode !== 'string') return 'Passcode is required.';
  if (passcode.length < MIN_PASSCODE_LENGTH) {
    return `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters.`;
  }
  if (passcode.length > MAX_PASSCODE_LENGTH) {
    return `Passcode must be at most ${MAX_PASSCODE_LENGTH} characters.`;
  }
  return null;
}

export function hashPasscode(passcode) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .scryptSync(passcode, salt, 32, { N: 16384, r: 8, p: 1 })
    .toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPasscode(passcode, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expected] = parts;
  const actual = crypto.scryptSync(passcode, salt, 32, { N: 16384, r: 8, p: 1 });
  const expectedBuf = Buffer.from(expected, 'hex');
  if (expectedBuf.length !== actual.length) return false;
  return crypto.timingSafeEqual(actual, expectedBuf);
}

// Opaque role tokens (host/guest) issued at create/join time. Compared in
// constant time like passcodes — they gate the host-only start-capture
// endpoint, so a guest holding the shared passcode still can't trigger it
// from a forged ?role=host URL.
export function generateToken() {
  return crypto.randomUUID();
}

export function verifyToken(provided, stored) {
  if (typeof provided !== 'string' || typeof stored !== 'string') return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function roomExpiry(now = Date.now()) {
  return now + ROOM_TTL_MS;
}

export function isExpired(expiresAt, now = Date.now()) {
  return typeof expiresAt !== 'number' || now >= expiresAt;
}
