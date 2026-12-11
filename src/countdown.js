let cachedOffset = null;

export async function fetchServerOffset(supabase) {
  if (cachedOffset !== null) return cachedOffset;

  const { data, error } = await supabase.rpc('get_server_time');
  if (error || !data) {
    throw new Error('Failed to fetch server time');
  }

  const serverNow = new Date(data).getTime();
  const localNow = Date.now();
  cachedOffset = serverNow - localNow;
  return cachedOffset;
}

export function getServerNow(serverOffset = 0) {
  return Date.now() + (cachedOffset ?? serverOffset);
}

export function startCountdown(startAtMs, onTick, serverOffset = 0) {
  let cancelled = false;
  let lastReported = null;

  function tick() {
    if (cancelled) return;
    const now = Date.now() + (cachedOffset ?? serverOffset);
    const diff = startAtMs - now;
    const remaining = Math.max(0, Math.ceil(diff / 1000));

    if (remaining !== lastReported) {
      lastReported = remaining;
      onTick(remaining);
    }

    if (diff <= 0) {
      cancelled = true;
      if (lastReported !== 0) {
        lastReported = 0;
        // Synchronous final tick: callers that cancel inside onTick(0)
        // would touch a handle startCountdown has not returned yet
        // (it returns after the first tick). Signal completion via the
        // return value instead — see room.js: resolve on remaining===0
        // without cancelling.
        onTick(0);
      }
      return;
    }

    setTimeout(tick, 50);
  }

  tick();

  return {
    cancel() {
      cancelled = true;
    }
  };
}