# Two Shot — Online Photobooth for Two

<p align="center">
  <img src="public/brand/mark.svg" alt="Two Shot logo" width="72" />
</p>

<h1 align="center">Two Shot</h1>

<p align="center"><strong>Two of you. One frame.</strong></p>

<p align="center">
  A free, private, browser-based photobooth for exactly two people in different places —
  synchronized countdown, shared background, one photo strip. No accounts. Nothing stored.
</p>

<p align="center">
  <a href="https://online-photobooth.vercel.app/"><strong>▶ Open a booth — online-photobooth.vercel.app</strong></a>
</p>

<p align="center">
  <img alt="Vanilla JS" src="https://img.shields.io/badge/Vite-%23646CFF.svg?style=flat-square&logo=vite&logoColor=white" />
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white" />
  <img alt="Vercel Serverless" src="https://img.shields.io/badge/Vercel%20Serverless-000000?style=flat-square&logo=vercel&logoColor=white" />
  <img alt="WebRTC" src="https://img.shields.io/badge/WebRTC-333333?style=flat-square&logo=webrtc&logoColor=white" />
  <img alt="MediaPipe" src="https://img.shields.io/badge/MediaPipe-009688?style=flat-square&logo=mediapipe&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-104%20passing-brightgreen?style=flat-square" />
</p>

<p align="center">
  <img src="docs-assets/landing.jpg" alt="Two Shot landing page — Two of you. One frame." width="860" />
</p>

---

## Why this exists

Most online photobooths either (a) put two strangers in a video call and screenshot them separately, or (b) upload your photos to a server you don't control. Two Shot does neither.

Two people join the same short-lived room from their own browsers. Each browser segments its own camera locally (MediaPipe), composites both people onto a shared background locally, and renders the live two-shot preview locally. Capture is synchronized to **server time**, so the shutter fires on both devices at the same instant. The host's frames are canonical and travel over the WebRTC data channel — the only place frames ever leave a device is peer-to-peer, between the two participants.

Nothing is stored server-side. Rooms expire. When the tab closes, the booth is gone.

**Live demo:** https://online-photobooth.vercel.app/

## The feature nobody else has: Afterglow

Every photobooth gives you a PNG. **Afterglow gives you a memory you can open in 2040.**

Afterglow is a single self-contained `.html` file with your selected frames embedded. No network, no dependencies, no server — it opens offline in any modern browser, forever. Inside it, a virtual safelight follows your pointer (as in a darkroom), and prints *develop* where the light lingers. You can pinch, zoom, and re-hang the strip like proof prints on a contact sheet.

It's a deliberate statement about who owns a photo: the file is yours, it needs nothing from us to keep working, and it can never be deleted by a shutdown, a pricing change, or an expired subscription.

## Features

- **True two-person booth** — host + guest, one shared stage, `together` (full-bleed, bottom-anchored) or `split` layouts for classic strips.
- **Server-synchronized countdown** — both shutters fire on Supabase server time (`get_server_time()` + client offset), not on drifting local clocks.
- **Local AI keying** — MediaPipe selfie segmentation + face-landmarker filters/looks run **on-device**; raw video never leaves the browser except peer-to-peer.
- **Film looks** — Natural, Noir, Sepia, Gold, Faded, Chrome, Rose, Moonlight — graded per person before compositing, so the grade travels into the strip.
- **Shared scenes** — procedural studio/backdrop scenes chosen by the host, rendered identically on both screens.
- **Photo strip studio** — themes, orientations, captions, keeper selection, PNG export.
- **Video recap** — countdown clips per slot stitched into a recap video (WebM/MP4 where supported), with still-frame fallback per slot.
- **Afterglow keepsake** — the offline HTML darkroom described above.
- **Passcode-locked rooms** — the room passcode is the one secret both sides share; it derives an AES-GCM key (PBKDF2, room-bound salt) that seals **all SDP/ICE signaling**. Anyone subscribing to the public Broadcast channel without the passcode sees ciphertext only, and forged plaintext is rejected — never downgraded.
- **Server-issued roles** — host/guest tokens issued by the serverless API, proven again at `/api/room/authorize` before the booth opens; roles come from `?role=` never trusted on their own.
- **Abuse controls** — Postgres-backed atomic rate limits (Supabase `consume_rate_limit` RPC) on every public endpoint — no external Redis to pay for or go down, uniform error responses (no room/passcode oracle), hourly cron cleanup of expired rooms.
- **Zero cost, zero tracking** — Vite + Vercel Serverless + Supabase free tiers. No paid services, no billing info, no analytics.

## How it works

```
Host browser ──create──▶ Vercel API ──▶ Supabase (rooms, RLS, tokens)
     │                        ▲                │
     │  passcode-derived      │ authorize      │ postgres_changes (room state)
     │  AES-GCM-sealed SDP/ICE│                │
     ▼                        │                ▼
  Local MediaPipe keying ─────┴── WebRTC ◀── Guest browser
  Local compositing          (data channel: canonical host frames at capture)
```

1. **Create/join** — `/api/room/create` and `/api/room/join` validate the passcode (hashed at rest), issue per-role tokens, and open a 2-hour room.
2. **Authorize** — the room page re-proves its token against `/api/room/authorize` (uniform 403 for missing/expired/wrong-token, so the endpoint can't enumerate rooms).
3. **Private signaling** — both browsers derive the same AES-GCM key from the passcode + room id. Offers/answers/candidates are sealed envelopes end to end; the durable `offer_sdp`/`answer_sdp` columns hold ciphertext, not SDP.
4. **Sync** — room state (background, ready flags, layout, `capture_starts_at`) flows through Supabase Realtime `postgres_changes`; the countdown is computed from server time on both clients.
5. **Capture** — at shutter time each side renders its local composite; the host sends canonical frames to the guest over the WebRTC data channel so both strips match.
6. **Develop** — pick keepers, export the strip (PNG), the recap (video), and/or **Afterglow** (offline HTML).

Trust boundaries are enforced server-side where the resource lives: passcode checks, token verification, rate limits, and cleanup auth (`CRON_SECRET`, timing-safe compare). Client state — roles, readiness, localStorage — is never trusted as authorization.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite + vanilla JavaScript / HTML / CSS | Smallest thing that fully serves two pages; no framework tax on a camera app |
| Segmentation & filters | `@mediapipe/tasks-vision` (on-device WASM) | Keying + face landmarks locally; video stays on the device |
| Signaling & room state | Supabase (Postgres + RLS + Realtime Broadcast/`postgres_changes`) | Durable room rows + ephemeral ICE broadcast, free tier, no custom server |
| API | Vercel Serverless Functions (`api/`) | Passcode validation, rate limiting, authorization, cleanup cron |
| Rate limiting | Postgres (`rate_limits` table + `consume_rate_limit` RPC) | Atomic fixed-window counters in the DB you already run — zero extra services, zero extra cost |
| Transport | WebRTC (Google STUN + Open Relay TURN) | Peer media + data channel; works behind most NATs |
| Crypto | WebCrypto AES-GCM + PBKDF2 | Dependency-free sealed signaling |

Locked architecture (see `AGENTS.md` in-repo notes / project plan): symmetric local compositing, host-canonical capture, server-time countdown, exactly 1 host + 1 guest. No server-side media storage, ever.

## Run it locally

**Prerequisites:** Node 22, a free [Supabase](https://supabase.com) project, the `rate_limits` table + `consume_rate_limit` RPC (included in the schema below).

```bash
git clone https://github.com/vyn-7/online-photobooth.git
cd online-photobooth
npm install
```

1. **Database** — create a `rooms` table matching your Supabase project's schema (id, passcode hash, role tokens, `offer_sdp`/`answer_sdp`, presence/ready flags, background, layout, `capture_starts_at`, `expires_at`) with RLS enabled, plus a `get_server_time()` function granted to `anon`. The app treats all of it as ciphertext/opaque where applicable.
2. **Environment** — copy the values below into `.env` (never commit it):

```dotenv
# Frontend (Vite, exposed to browser — public by design)
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>

# Serverless functions only (never exposed to the client)
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service role key>

# Shared secret Vercel Cron sends as "Authorization: Bearer <secret>" to /api/cleanup
CRON_SECRET=<long random string>
```

3. **Dev:**

```bash
npm run dev        # HTTPS Vite on :3000 + local API server on :3001
# or: npm run dev:vite / npm run dev:api separately
```

> Camera + `crypto.subtle` require a secure context: `localhost` or HTTPS. The dev config reads `192.168.1.22+2.pem` / `-key.pem` if present (mkcert-style LAN certs, gitignored via `*.pem`) — swap in your own or use `localhost`.

4. **Verify:**

```bash
npm test           # 104 tests (unit: filters, compositor, countdown, data channel, recap budget, API validation…)
npm run build      # production build to dist/
```

Open two browsers (or a private window), create a booth as host, join as guest with the code + passcode, set a scene, mark ready, and press the shutter.

## Project structure

```
index.html / room.html     Landing + booth pages (SEO/OG meta, JSON-LD, noindex on room)
src/
  room.js                  Booth orchestration (state machine: scene → sit → keepers → develop)
  main.js                  Landing create/join flows
  compositor.js            Symmetric local compositing (both browsers render the shared stage)
  segmentation.js          MediaPipe selfie segmentation
  filters.js / looks.js    Face-landmarker filters + film looks (per-person grades)
  backgrounds.js           Shared procedural scenes
  webrtc.js                Peer connection, ICE trickle, reconnect/ICE-restart, sealed signaling
  signal-crypto.js         Passcode → AES-GCM sealing of SDP/ICE (PBKDF2, room-bound salt)
  datachannel.js           Canonical-frame transfer at capture
  countdown.js             Server-time offset + synchronized countdown
  photostrip.js             Strip themes/orientations/render/export
  recap.js / slotrecorder.js  Countdown-clip recording + recap assembly
  afterglow.js             Offline HTML keepsake generator (the darkroom file)
  afterglow-preview.js     In-app Afterglow preview (iframe-isolated)
  voice.js / proximity.js  Mic + presence helpers
api/
  room/create.js join.js authorize.js start-capture.js
  cleanup.js               Hourly cron sweep (CRON_SECRET-gated)
  _lib/                    db, ratelimit (Postgres RPC), util (tokens/passcodes)
public/                    brand mark, fonts, OG preview, robots.txt, sitemap.xml
scripts/dev-api-server.mjs Local API mirror for `npm run dev`
tests/                     node:test suites
```

## Security model (the short version)

- **Untrusted input in, nothing assumed:** room codes, passcodes, tokens, and SDP are all validated at the API boundary; roles from URL params are re-proven against server-issued tokens.
- **Sealed signaling:** SDP/ICE only ever travels as AES-GCM ciphertext under a passcode-derived key. Plaintext fallback does not exist.
- **No oracles:** wrong passcode, full room, expired room, and wrong token return the same status + message.
- **Rate-limited everything public**, oversized inputs rejected before hashing work, `Cache-Control: no-store` on auth endpoints.
- **Headers:** CSP (no `unsafe-eval`; `wasm-unsafe-eval` for MediaPipe only), `X-Frame-Options: DENY`, `nosniff`, HSTS, `Permissions-Policy` scoped to camera/mic on `self`.
- **No media at rest:** frames live in browser memory and peer-to-peer transit only. Rooms (metadata rows) expire and are swept hourly.
- Known residuals are documented honestly in-repo (e.g. role tokens in `sessionStorage` — an accepted trade-off of the two-party session model; Broadcast authorization limits). New security-sensitive work follows: validate → authenticate → authorize → resource controls → minimal safe response.

## SEO notes

Landing is indexable (`robots.txt` + `sitemap.xml` → `/` only), carries canonical/OG/Twitter metadata and `WebSite` JSON-LD, and uses a 1200×630 OG preview. The private room page is `noindex,nofollow` and excluded from the sitemap. Copy targets the queries people actually type: *online photobooth for two*, *remote photobooth with friend*, *private photobooth no upload*, *photo strip booth online*.

## Roadmap / known limits

- AI realism pass (optional, non-blocking): the unmodified composite is always the fallback; no provider is wired yet.
- iOS Safari camera/mic quirks are handled defensively, but two real devices remain the real test.
- Exactly two participants by design — multi-party is a different product.

## License

MIT — see [LICENSE](LICENSE). Built as a portfolio piece: a camera app that treats privacy as architecture, not a settings toggle.

---

<p align="center"><em>Two of you. One frame. Nothing stored.</em></p>
