import { getClientIp, rateLimit } from '../_lib/ratelimit.js';
import { getServiceClient } from '../_lib/db.js';
import { isExpired, verifyToken } from '../_lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { roomId, hostToken } = req.body ?? {};
  // Only the edge-resolved address keys the bucket. The host token is the
  // authorization proof; a caller-supplied fingerprint is not.
  const clientKey = getClientIp(req);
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

    // Fail closed: only a server-minted host token starts the countdown.
    // Rows without one predate the token gate (long expired under the 2h
    // TTL) and get no passcode fallback — a guest holding only the shared
    // passcode must never trigger capture from a forged ?role=host URL.
    if (!room.host_token || !verifyToken(hostToken, room.host_token)) {
      return res.status(403).json({ error: 'Only the host can start the countdown.' });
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
    // first countdown ends. Clients hold "Get ready" through this lead.
    const startAt = Date.now() + 3000;
    const startIso = new Date(startAt).toISOString();

    // Compare-and-set on the value we just read: two nearly simultaneous
    // starts cannot both win, and a retake (past timestamp) is still
    // allowed because it replaces the old value.
    let update = db.from('rooms').update({ capture_starts_at: startIso }).eq('id', roomId);
    update = room.capture_starts_at
      ? update.eq('capture_starts_at', room.capture_starts_at)
      : update.is('capture_starts_at', null);
    const { data: claimedStart, error: updateError } = await update.select('id');

    if (updateError) throw updateError;

    if (!claimedStart || claimedStart.length === 0) {
      const { data: current } = await db
        .from('rooms')
        .select('capture_starts_at')
        .eq('id', roomId)
        .maybeSingle();
      const existing = new Date(current?.capture_starts_at ?? '').getTime();
      if (Number.isFinite(existing) && existing > Date.now() - 1000) {
        return res.status(200).json({ startAt: existing });
      }
      return res.status(409).json({ error: 'The countdown is already changing. Try again.' });
    }

    return res.status(200).json({ startAt });
  } catch (err) {
    console.error('[start-capture] failed:', err.message);
    return res.status(503).json({ error: 'Could not start capture. Try again later.' });
  }
}
