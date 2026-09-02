# Online Photobooth

A two-person virtual photobooth. Create a room, share the code and passcode
with a friend, and take photo strips together in the browser. Photos are
generated and downloaded client-side; nothing is stored on a server.

## Stack

- Vite + vanilla JS/HTML/CSS
- Vercel serverless functions (`/api`)
- Supabase (PostgreSQL + Realtime) for room state, presence, and signaling
- Upstash Redis for rate limiting

## Development

```bash
npm install
npm test        # unit tests
npm run dev     # UI only at http://localhost:5173
npx vercel dev  # UI + API at http://localhost:3000
```

## Setup

Copy `.env.example` to `.env` and fill in:

1. **Supabase** (free tier): create a project at supabase.com, then open the
   SQL Editor, paste `schema.sql`, and run it. It creates the `rooms` table,
   its row level security policies (browsers can read rooms and update only
   collaboration columns), enables Realtime streaming for the table, and adds
   the `get_server_time()` helper. Copy the Project URL, anon key, and service
   role key from Settings > API into the `VITE_SUPABASE_*` and `SUPABASE_*`
   values.

2. **Upstash**: create a free Redis with the REST API and set
   `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`. Without these the
   rate limiter is skipped in local dev and fails closed in production.

3. **Cron**: set `CRON_SECRET` to a random string. The hourly cleanup cron
   sends it as a bearer token to `/api/cleanup`.

## API

| Endpoint | Method | Description |
|---|---|---|
| `/api/room/create` | POST | `{ passcode }` → creates a room, returns `{ roomId }` |
| `/api/room/join` | POST | `{ roomId, passcode }` → verifies passcode, claims the guest slot |
| `/api/cleanup` | GET | Deletes expired rooms (cron only) |

## Room schema

PostgreSQL table `public.rooms` — see `schema.sql`. Key columns:
`passcode_hash` (scrypt, verified server-side only), `expires_at`,
`host_joined`/`guest_joined`, `ready_host`/`ready_guest`, `background`,
`layout`, `capture_starts_at`, plus durable WebRTC SDPs in `offer_sdp`/
`answer_sdp`. Ephemeral ICE candidates travel over Supabase broadcast
channels instead of being stored.
