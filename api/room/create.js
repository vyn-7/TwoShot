import { getClientIp, rateLimit } from '../_lib/ratelimit.js';
import { getServiceClient } from '../_lib/db.js';
import {
  generateRoomId,
  generateToken,
  hashPasscode,
  roomExpiry,
  sanitizeBrowserId,
  validatePasscode
} from '../_lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { passcode, fp } = req.body ?? {};
  // Per-browser bucket when the client sent a well-formed ID, IP-only
  // otherwise (private mode, old clients) — never a request failure.
  const browserId = sanitizeBrowserId(fp);
  const clientKey = browserId ? `${getClientIp(req)}:${browserId}` : getClientIp(req);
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
    const passcodeHash = hashPasscode(passcode);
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
        host_token: hostToken
      });

      if (!error) {
        return res.status(201).json({ roomId, expiresAt: roomExpiry(now), hostToken });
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
