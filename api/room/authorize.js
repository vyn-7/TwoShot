import { getClientIp, rateLimit } from '../_lib/ratelimit.js';
import { getServiceClient } from '../_lib/db.js';
import { isExpired, verifyToken } from '../_lib/util.js';

// Proves that the browser opening the booth is the host or guest that the
// create/join API admitted. The room page has no other way to tell a real
// participant from someone who copied the room code out of a URL.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { roomId, role, token } = req.body ?? {};
  if (typeof roomId !== 'string' || !/^[A-Z2-9]{4,12}$/.test(roomId)) {
    return res.status(400).json({ error: 'Invalid room code.' });
  }
  if (role !== 'host' && role !== 'guest') {
    return res.status(400).json({ error: 'Invalid role.' });
  }
  if (typeof token !== 'string' || token.length === 0 || token.length > 256) {
    return res.status(403).json({ error: 'This booth is unavailable or the invite has expired.' });
  }

  const limit = await rateLimit('room/authorize', `${getClientIp(req)}:${roomId}`);
  if (!limit.ok) {
    return res.status(limit.status).json({ error: limit.error });
  }

  let db;
  try {
    db = getServiceClient();
  } catch (err) {
    console.error('[authorize] DB config error:', err.message);
    return res.status(503).json({ error: 'Server storage not configured.' });
  }

  try {
    const { data: room, error } = await db
      .from('rooms')
      .select('expires_at, host_token, guest_token')
      .eq('id', roomId)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') throw error;

    // Not-found, expired, and wrong-token all return the same response so
    // this cannot be used to enumerate live rooms or probe token formats.
    const unavailable = () =>
      res.status(403).json({ error: 'This booth is unavailable or the invite has expired.' });

    if (!room || isExpired(new Date(room.expires_at).getTime())) {
      return unavailable();
    }

    const stored = role === 'host' ? room.host_token : room.guest_token;
    if (!stored || !verifyToken(token, stored)) {
      return unavailable();
    }

    return res.status(200).json({ ok: true, role, expiresAt: room.expires_at });
  } catch (err) {
    console.error('[authorize] failed:', err.message);
    return res.status(503).json({ error: 'Could not verify this booth. Try again.' });
  }
}
