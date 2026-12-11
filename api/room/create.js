import { getClientIp, rateLimit } from '../_lib/ratelimit.js';
import { getServiceClient } from '../_lib/db.js';
import {
  generateRoomId,
  generateToken,
  hashPasscode,
  hashToken,
  normalizePasscode,
  OPEN_ROOM_HASH,
  roomExpiry,
  validatePasscode
} from '../_lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { passcode } = req.body ?? {};
  // Rate-limit key is the edge-resolved client address only. A browser-
  // supplied fingerprint is attacker-controlled, so mixing it into the key
  // would let one caller mint a fresh bucket per request.
  const clientKey = getClientIp(req);
  const limit = await rateLimit('room/create', clientKey);
  if (!limit.ok) {
    return res.status(limit.status).json({ error: limit.error });
  }

  const passcodeError = validatePasscode(passcode);
  if (passcodeError) {
    return res.status(400).json({ error: passcodeError });
  }

  let db;
  try {
    db = getServiceClient();
  } catch (err) {
    console.error('[create] DB config error:', err.message);
    return res.status(503).json({ error: 'Server storage not configured.' });
  }

  try {
    const now = Date.now();
    const normalizedPasscode = normalizePasscode(passcode);
    const passcodeHash = normalizedPasscode ? hashPasscode(normalizedPasscode) : OPEN_ROOM_HASH;
    const expiresAt = new Date(roomExpiry(now)).toISOString();
    // Opaque proof of hosthood, stored server-side and handed to the
    // creator once. The browser keeps it in sessionStorage and presents
    // it to /api/room/start-capture — never in URLs, never to the guest.
    const hostToken = generateToken();

    for (let attempt = 0; attempt < 5; attempt++) {
      const roomId = generateRoomId();
      // The unique primary key makes collisions fail rather than overwrite;
      // code 23505 means the ID was taken, so draw another one.
      const { error } = await db.from('rooms').insert({
        id: roomId,
        passcode_hash: passcodeHash,
        expires_at: expiresAt,
        host_token: hashToken(hostToken)
      });

      if (!error) {
        return res.status(201).json({ roomId, expiresAt, hostToken, hasPasscode: Boolean(normalizedPasscode) });
      }
      if (error.code !== '23505') {
        throw error;
      }
    }

    return res.status(500).json({ error: 'Could not allocate a room ID. Try again.' });
  } catch (err) {
    console.error('[create] failed:', err.message);
    return res.status(503).json({ error: 'Could not create room. Try again later.' });
  }
}
