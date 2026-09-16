import { getClientIp, rateLimit } from '../_lib/ratelimit.js';
import { getServiceClient } from '../_lib/db.js';
import { generateToken, isExpired, sanitizeBrowserId, verifyPasscode } from '../_lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { roomId, passcode, fp } = req.body ?? {};
  if (typeof roomId !== 'string' || !/^[A-Z2-9]{4,12}$/.test(roomId)) {
    return res.status(400).json({ error: 'Invalid room code.' });
  }

  // Count attempts per IP + room + browser so one passcode can't be
  // brute-forced; missing/malformed browser IDs fall back to IP + room.
  const browserId = sanitizeBrowserId(fp);
  const clientKey = browserId
    ? `${getClientIp(req)}:${roomId}:${browserId}`
    : `${getClientIp(req)}:${roomId}`;
  const limit = await rateLimit('room/join', clientKey);
  if (!limit.ok) {
    return res.status(limit.status).json({ error: limit.error });
  }

  let db;
  try {
    db = getServiceClient();
  } catch (err) {
    console.error('[join] DB config error:', err.message);
    return res.status(503).json({ error: 'Server storage not configured.' });
  }

  try {
    const { data: room, error: fetchError } = await db
      .from('rooms')
      .select('passcode_hash, expires_at, guest_joined')
      .eq('id', roomId)
      .maybeSingle();

    if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;

    if (!room || isExpired(new Date(room.expires_at).getTime())) {
      return res.status(404).json({ error: 'Room not found or expired.' });
    }

    // Wrong passcode and full room share one 403 + message: on a full
    // room a distinct 409 would confirm a guessed passcode was correct,
    // turning the endpoint into a passcode oracle.
    if (!verifyPasscode(String(passcode ?? ''), room.passcode_hash)) {
      return res.status(403).json({ error: 'Incorrect passcode or room unavailable.' });
    }

    // Atomic claim: the update only lands while the slot is still free.
    // The guest token is minted in the same write, so exactly one joiner
    // ever holds it.
    const guestToken = generateToken();
    const { data: claimed, error: claimError } = await db
      .from('rooms')
      .update({ guest_joined: true, guest_token: guestToken })
      .eq('id', roomId)
      .is('guest_joined', false)
      .select('id');

    if (claimError) throw claimError;

    if (!claimed || claimed.length === 0) {
      return res.status(403).json({ error: 'Incorrect passcode or room unavailable.' });
    }

    return res.status(200).json({ ok: true, role: 'guest', roomId, guestToken });
  } catch (err) {
    console.error('[join] failed:', err.message);
    return res.status(503).json({ error: 'Could not join room. Try again later.' });
  }
}
