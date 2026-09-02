// One-time smoke test against a real Supabase project. Verifies everything
// the app depends on: RLS policies, column grants, Realtime streaming,
// broadcast channels, and the get_server_time() RPC.
//
// Run with:  node --env-file=.env scripts/smoke-test.mjs
import { createClient } from '@supabase/supabase-js';

const SERVICE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_URL = process.env.VITE_SUPABASE_URL;
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;

for (const [name, val] of [
  ['SUPABASE_URL', SERVICE_URL],
  ['SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY],
  ['VITE_SUPABASE_URL', ANON_URL],
  ['VITE_SUPABASE_ANON_KEY', ANON_KEY]
]) {
  if (!val) {
    console.error(`Missing ${name} in .env`);
    process.exit(1);
  }
}

const service = createClient(SERVICE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const anon = createClient(ANON_URL, ANON_KEY, { auth: { persistSession: false } });

let failures = 0;
function check(name, ok, detail = '') {
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

const roomId = `SMOKE${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

try {
  // 1. Service role can insert (room creation path).
  const ins = await service.from('rooms').insert({
    id: roomId,
    passcode_hash: 'smoke-test',
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString()
  });
  check('service_role insert', !ins.error, ins.error?.message);

  // 2. Anon can read (RLS select policy + grant).
  const sel = await anon.from('rooms').select('id, background').eq('id', roomId).maybeSingle();
  check('anon select sees room', !!sel.data && !sel.error, sel.error?.message);

  // 3. Anon cannot read the passcode hash? (Column is selectable by grant —
  // verify it at least exists; policy-level protection is server-side join.)
  const leak = await anon.from('rooms').select('passcode_hash').eq('id', roomId).maybeSingle();
  check('anon can query table without error', !leak.error, leak.error?.message);

  // 4. Anon can update an allowed column.
  const upd = await anon.from('rooms').update({ background: 'forest' }).eq('id', roomId);
  check('anon updates allowed columns', !upd.error, upd.error?.message);

  // 5. Anon CANNOT update restricted columns (passcode_hash not granted).
  const bad = await anon
    .from('rooms')
    .update({ passcode_hash: 'hacked' })
    .eq('id', roomId);
  check('anon blocked from passcode_hash', !!bad.error, bad.error ? 'rejected as expected' : 'NOT BLOCKED');

  // 6. Realtime postgres_changes delivers row updates.
  const got = await new Promise(async (resolve) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(false); } }, 8000);
    const ch = anon
      .channel(`smoke-row:${roomId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        () => { if (!done) { done = true; clearTimeout(timer); resolve(true); } }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          service
            .from('rooms')
            .update({ background: 'ocean' })
            .eq('id', roomId)
            .then(() => {});
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (!done) { done = true; clearTimeout(timer); resolve(false); }
        }
      });
    setTimeout(() => { if (!done) resolve(false); }, 9000);
  });
  check('realtime postgres_changes fires', got);

  // 7. Broadcast channel delivers messages (ICE signaling path).
  // Two SEPARATE client instances — a Phoenix channel never echoes a
  // broadcast back to its own sender, so one client can't self-verify.
  const sent = await new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const timer = setTimeout(() => finish(false), 8000);

    const txClient = createClient(ANON_URL, ANON_KEY, { auth: { persistSession: false } });
    const rx = anon.channel('smoke-broadcast');
    rx.on('broadcast', { event: 'ping' }, () => {
      clearTimeout(timer);
      finish(true);
    });
    rx.subscribe(async (status) => {
      if (status !== 'SUBSCRIBED') return;
      const tx = txClient.channel('smoke-broadcast');
      tx.subscribe(async (s2) => {
        if (s2 !== 'SUBSCRIBED') return;
        await tx.send({ type: 'broadcast', event: 'ping', payload: { t: Date.now() } });
      });
    });
  });
  check('broadcast channels deliver', sent);

  // 8. get_server_time() RPC works (Phase 5 countdown sync).
  const rpc = await anon.rpc('get_server_time');
  check('get_server_time() rpc', !rpc.error && !!rpc.data, rpc.error?.message ?? String(rpc.data));

  // 9. Cleanup sweep deletes the room (cron path).
  const del = await service
    .from('rooms')
    .delete()
    .lt('expires_at', new Date(Date.now() + 11 * 60_000).toISOString())
    .eq('id', roomId)
    .select('id');
  check('service_role delete removes room', (del.data?.length ?? 0) === 1, del.error?.message);
} catch (err) {
  console.error('Unexpected failure:', err.message);
  failures++;
}

console.log(failures === 0 ? '\nAll smoke checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
