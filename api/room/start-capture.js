import { getClientIp, rateLimit } from '../_lib/ratelimit.js';
import { getServiceClient } from '../_lib/db.js';
import { isExpired, sanitizeBrowserId, verifyPasscode, verifyToken } from '../_lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { roomId, passcode, hostToken, fp } = req.body ?? {};
  const browserId = sanitizeBrowserId(fp);
  const clientKey = browserId ? `${getClientIp(req)}:${browserId}` : getClientIp(req);
  const limit = await rateLimit('room/start-capture', clientKey);
  if (!limit.ok) {
    return res.status(limit.status).json({ error: limit.error });
  }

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
      .select('passcode_hash, expires_at, host_joined, guest_joined, capture_starts_at, host_token')
      .eq('id', roomId)
      .maybeSingle();

    if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;

    if (!room || isExpired(new Date(room.expires_at).getTime())) {
      return res.status(404).json({ error: 'Room not found or expired.' });
    }

    if (room.host_token) {
      // Token-issued rooms: only the creator's browser holds this value,
      // so a guest with the shared passcode and a forged ?role=host URL
      // still can't start the countdown.
      if (!verifyToken(hostToken, room.host_token)) {
        return res.status(403).json({ error: 'Only the host can start the countdown.' });
      }
    } else if (!verifyPasscode(String(passcode ?? ''), room.passcode_hash)) {
      // Legacy rooms created before tokens existed fall back to the
      // passcode check.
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

    // Sync lead so the Realtime propagation reaches the guest before the
    // first countdown ends. 3s is ample (propagation is typically well
    // under a second); the client holds the "Get ready" title with no
    // number during the lead, so every shot's numbered run stays an even
    // 10..1 regardless of this buffer.
    const startAt = Date.now() + 3000;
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
