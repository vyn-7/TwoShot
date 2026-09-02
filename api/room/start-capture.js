import { getClientIp, rateLimit } from '../_lib/ratelimit.js';
import { getServiceClient } from '../_lib/db.js';
import { isExpired, verifyPasscode } from '../_lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const limit = await rateLimit('room/start-capture', getClientIp(req));
  if (!limit.ok) {
    return res.status(limit.status).json({ error: limit.error });
  }

  const { roomId, passcode } = req.body ?? {};
  if (typeof roomId !== 'string' || !/^[A-Z2-9]{4,12}$/.test(roomId)) {
    return res.status(400).json({ error: 'Invalid room code.' });
  }

  let db;
  try {
    db = getServiceClient();
  } catch (err) {
    console.error('[start-capture] DB config error:', err.message);
    return res.status(503).json({ error: 'Server storage not configured.' });
  }

  try {
    const { data: room, error: fetchError } = await db
      .from('rooms')
      .select('passcode_hash, expires_at, host_joined, guest_joined, capture_starts_at')
      .eq('id', roomId)
      .maybeSingle();

    if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;

    if (!room || isExpired(new Date(room.expires_at).getTime())) {
      return res.status(404).json({ error: 'Room not found or expired.' });
    }

    if (!verifyPasscode(String(passcode ?? ''), room.passcode_hash)) {
      return res.status(403).json({ error: 'Incorrect passcode.' });
    }

    if (!room.host_joined || !room.guest_joined) {
      return res.status(409).json({ error: 'Both participants must be in the room.' });
    }

    if (room.capture_starts_at) {
      const existing = new Date(room.capture_starts_at).getTime();
      if (existing > Date.now()) {
        return res.status(200).json({ startAt: existing });
      }
    }

    const startAt = Date.now() + 5000;
    const { error: updateError } = await db
      .from('rooms')
      .update({ capture_starts_at: new Date(startAt).toISOString() })
      .eq('id', roomId);

    if (updateError) throw updateError;

    return res.status(200).json({ startAt });
  } catch (err) {
    console.error('[start-capture] failed:', err.message);
    return res.status(503).json({ error: 'Could not start capture. Try again later.' });
  }
}
