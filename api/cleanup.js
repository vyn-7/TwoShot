import { getServiceClient } from './_lib/db.js';
import { getClientIp, rateLimit } from './_lib/ratelimit.js';
import { timingSafeEqualString } from './_lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const limit = await rateLimit('cleanup', getClientIp(req));
  if (!limit.ok) {
    return res.status(limit.status).json({ error: limit.error });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return res.status(500).json({ error: 'CRON_SECRET is not configured.' });
  }
  const auth = req.headers.authorization;
  if (!timingSafeEqualString(auth ?? '', `Bearer ${secret}`)) {
    return res.status(401).json({ error: 'Unauthorized.' });
  }

  let db;
  try {
    db = getServiceClient();
  } catch (err) {
    console.error('[cleanup] DB config error:', err.message);
    return res.status(503).json({ error: 'Server storage not configured.' });
  }

  try {
    const { data, error } = await db
      .from('rooms')
      .delete()
      .lt('expires_at', new Date().toISOString())
      .select('id');

    if (error) throw error;

    return res.status(200).json({ removed: data?.length ?? 0 });
  } catch (err) {
    console.error('[cleanup] sweep failed:', err.message);
    return res.status(503).json({ error: 'Cleanup failed.' });
  }
}
