# Two Shot

<p align="center">
  <img src="public/brand/mark.svg" alt="Two Shot logo" width="72" />
</p>

<h1 align="center">Two Shot</h1>

<p align="center">Online photobooth for one or two people. Solo booth locally, or a shared room for two.</p>

<p align="center">
  <a href="https://two-shot-photobooth.vercel.app/">two-shot-photobooth.vercel.app</a>
</p>

<p align="center">
  <img alt="Vanilla JS" src="https://img.shields.io/badge/Vite-%23646CFF.svg?style=flat-square&logo=vite&logoColor=white" />
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white" />
  <img alt="Vercel Serverless" src="https://img.shields.io/badge/Vercel%20Serverless-000000?style=flat-square&logo=vercel&logoColor=white" />
  <img alt="WebRTC" src="https://img.shields.io/badge/WebRTC-333333?style=flat-square&logo=webrtc&logoColor=white" />
  <img alt="MediaPipe" src="https://img.shields.io/badge/MediaPipe-009688?style=flat-square&logo=mediapipe&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-110%20passing-brightgreen?style=flat-square" />
</p>

<p align="center">
  <img src="docs-assets/strip.jpg" alt="Two Shot photo strip example" width="360" />
</p>

## What it does

Start with a welcome dialog. Choose solo or two-person mode, pick a layout from visual tiles, and continue. The camera starts only after you continue.

Solo mode runs entirely in your browser. No room, no passcode, no server. You can turn background removal on or off. Solo layouts include all eight strip shapes: 4x1, 2x2, 1x4, 3x2, 4x2, 3x3, 2x3, and 2x4.

Two-person mode opens a short-lived room. Each browser removes its own background locally, composites both people onto a shared scene, and shows a live preview with the host on the left and the guest on the right, stuck close together. The host starts a countdown synced to server time. You pick the keepers, then download the strip or a recap video.

No accounts. No uploads. Frames never touch a server. Duo rooms expire after two hours and are deleted.

**Live demo:** https://two-shot-photobooth.vercel.app/

## Features

- **Solo booth.** Local-only session with optional background removal. No room row, no signaling, no server clock needed. No Ready step: the shutter is always available.
- **Two-person booth.** One host and one guest on a shared stage. Background removal is always on. Layouts: `together` (full bleed, bottom anchored, pair touching) and `split`.
- **Server-synced countdown.** Capture times come from Supabase server time (`get_server_time()` plus a client offset), so both devices fire together.
- **On-device background removal.** MediaPipe selfie segmentation runs in the browser. A GPU failure falls back to CPU automatically. Capture re-segments each still at shutter time, keeps partial and soft-limb masks instead of trimming them to one component, sharpens edges, and decontaminates edge colours. A frame with nobody in it stays background-removed rather than falling back to the raw camera.
- **Film grades.** Natural, Lagoon, Tungsten, Noir, Sepia, Chrome, Faded, Moonlight, Rose, Flash. Graded per person before compositing.
- **Shared scenes.** Procedural backdrops selected by the host, rendered identically on both screens.
- **Face filters.** 28 hand-drawn props (eyewear, headwear, moustaches) tracked per person with MediaPipe FaceLandmarker and baked into every capture, the strip, and the recap. Host and guest choose independently; the remote choice syncs over the data channel with an allowlisted id check.
- **Strip export.** Film, ticket, and editorial photostrip stocks (the picker previews the printed material, not just a colour), eight frame layouts, optional caption, keeper selection, PNG download. The site URL stays in the footer even when a caption is set.
- **Video recap.** Per-shot clips stitched into a recap video (WebM or MP4 where supported), with stills as fallback.
- **Voice and presence.** Microphone mute state and a speaking indicator during setup and photo selection.
- **Passcode rooms.** Passcode is optional. With one, it derives an AES-GCM key (PBKDF2, room-bound salt) that seals all SDP and ICE signaling. Without one, the room code alone admits the guest and signaling uses a room-bound key.
- **Server-issued roles.** Host and guest tokens are issued by the API and re-verified before the booth opens. The `role` URL parameter is never trusted.
- **Rate limiting.** Postgres-backed counters (`consume_rate_limit` RPC) on every public endpoint. No external limiter service.
- **Cleanup cron.** Daily sweep of expired rooms at 04:00 UTC, gated by `CRON_SECRET`.

## Architecture

| Layer | Choice |
|---|---|
| Frontend | Vite, vanilla JavaScript, HTML, CSS |
| Segmentation and film | `@mediapipe/tasks-vision` (on-device WASM) |
| Room state and signaling | Supabase Postgres with RLS, Realtime `postgres_changes` for room state, Broadcast for ICE |
| API | Vercel Serverless Functions in `api/` |
| Rate limiting | Postgres `rate_limits` table and `consume_rate_limit` RPC |
| Transport | WebRTC with Google STUN and Open Relay TURN |
| Signaling crypto | WebCrypto AES-GCM and PBKDF2 |

Compositing is local on both browsers. The host captures canonical frames and sends them to the guest over the WebRTC data channel at capture time. Countdown timing uses server time on both clients. The room is exactly one host and one guest.

## Flow

1. **Create or join.** The API validates the passcode, hashes it at rest, issues role tokens, and opens a two-hour room.
2. **Authorize.** The room page proves its token against `/api/room/authorize`. Missing, expired, and invalid tokens return the same response.
3. **Signaling.** Both browsers derive the same AES-GCM key from passcode and room id. Offers, answers, and candidates travel as sealed envelopes only.
4. **Sync.** Background, layout, readiness, and capture start time flow through Supabase Realtime.
5. **Capture.** At shutter time each side composites locally. The host sends canonical frames over the data channel so both strips match.
6. **Export.** Pick keepers, then download the strip PNG or the recap video.

## Security notes

- Inputs are validated at API boundaries. Roles from URL parameters are re-proven against server-issued tokens.
- SDP and ICE only travel as AES-GCM ciphertext under a passcode-derived key.
- Wrong passcode, full room, expired room, and wrong token return the same status and message.
- Public endpoints are rate limited. Oversized inputs are rejected before hashing work.
- Response headers include CSP, frame denial, content type sniffing protection, HSTS, and a scoped Permissions Policy.
- Frames exist in browser memory and peer-to-peer transit only. Room metadata expires and is swept by cron.
- Known residuals are documented in the repository. Role tokens live in `sessionStorage`, which is an accepted trade-off for a two-party session. Broadcast authorization has documented limits.

## Run locally

Requirements: Node 22 and a free Supabase project.

```bash
git clone https://github.com/vyn-7/TwoShot.git
cd TwoShot
npm install
```

1. Create the `rooms` table and the `rate_limits` table in Supabase, plus the `consume_rate_limit` RPC and the `get_server_time()` function. Enable Row Level Security on `rooms`. Grant `get_server_time` to `anon`.
2. Create a `.env` file. Do not commit it.

```dotenv
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service role key>
CRON_SECRET=<long random string>
```

3. Start development.

```bash
npm run dev
```

`npm run dev` serves HTTPS Vite on port 3000 and the local API server on port 3001. Camera access and `crypto.subtle` require a secure context such as `localhost` or HTTPS.

4. Verify.

```bash
npm test
npm run build
```

Open the landing page and choose Solo booth for a local session, or create a room as host and join as guest in a second browser. Set a scene, press ready, and start the countdown.

## Project structure

```
index.html / room.html       Landing and booth pages
src/
  room.js                    Booth flow and state
  main.js                    Landing create and join
  compositor.js              Local compositing
  segmentation.js            MediaPipe segmentation
  films.js                   Film grades
  backgrounds.js             Shared scenes
  webrtc.js                  Peer connection and signaling
  signal-crypto.js           Passcode key derivation and sealing
  datachannel.js             Canonical frame transfer
  countdown.js               Server time offset and countdown
  photostrip.js              Strip themes, geometry, footer, export
  recap.js                   Recap video assembly
  slotrecorder.js            Per-shot clip recording
  voice.js                   Microphone and speaking state
api/
  room/                      create, join, authorize, start-capture
  cleanup.js                 Expired room sweep
  _lib/                      Database, rate limiting, utilities
public/                      Brand assets, fonts, OG preview
tests/                       Unit tests
```

## SEO

The landing page is indexable. It includes a Google site verification tag, canonical, Open Graph and Twitter cards with a 1200x630 preview, `WebSite` and `WebApplication` JSON-LD, `robots.txt`, and `sitemap.xml`. Static fonts and photos carry cache headers. The room page is `noindex,nofollow,noarchive` and excluded from the sitemap.

## Known limits

- The AI realism pass is not implemented. The standard composite is the output.
- Two real devices remain the definitive camera and microphone test.
- Solo mode is local-only. It has no room, invite link, or peer. Duo mode supports exactly one host and one guest.

## License

MIT. See [LICENSE](LICENSE).
