# AAO KHELTE HAI: status (2026-12-26, M3)

Standalone desktop-browser 3v3 tactical FPS, bodycam-inspired. No reused BODYCAM content.

## Architecture
- client/: TypeScript, Vite, @babylonjs/core 9.40; WebGPU with WebGL2 fallback
  - engine.ts, scene.ts, textures.ts (procedural placeholders), effects.ts (presets), panel.ts, main.ts (stats, benchmark)
- server/: Node, @colyseus/core + ws-transport 0.18, 127.0.0.1:2567 (HOST/PORT override)
  - testRoom.ts (room "test", max 6, 30 Hz), playerSim.ts (authoritative movement)
- shared/net.ts: message types, input validation, interpolation, latency queue
- client session.ts (prediction, reconciliation, reconnect), remotes.ts (placeholder bodies)
- shared/: constants, level.ts (test area: rendering and collision), movement.ts (pure fixed-step
  60 Hz simulation, used by client and server), net.ts, test/
- client input.ts (keys, mouse, pointer lock) and cameraRig.ts (presentation only)
- Supabase only at the accounts milestone. Cloudflare Pages for the client.

## Rules
Budget 0 INR. One milestone at a time, with approval. Ask before paid services,
major architecture changes or destructive operations. Test before push.

## Completed
- M0 skeleton with Babylon.js and Colyseus. On cloud Linux (Node 22.24): npm ci, build,
  server start (HTTP 200) and client dev/preview in headless Chromium all passed.

- M1 benchmark scene: PBR placeholders, sun + 2 lamps, shadows, fog, one-time reflection probe,
  lens distortion, vignette, tone mapping, presets low/medium/high, resolution scale,
  camera sway toggle, FPS/CPU/GPU/draw stats, 12 s benchmark with JSON output.

## Commands
npm ci | npm test | npm run build | npm run start:server | npm run dev:client
(the benchmark needs only the client; add ?engine=webgl2 to force the fallback; H hides the panel)

## Measurements (cloud, software rendering, NOT representative of real GPUs)
1280x720, medium: WebGL2 8 FPS, first frame 949 ms; WebGPU 4 FPS, first frame 887 ms.
35 draw calls, 890 triangles. First-frame time is from localhost.

## M2: first-person movement
Controls: click to play, WASD move, mouse look, Space jump, C crouch, Esc pause, H hide panel.
C is used for crouch because Ctrl+W closes the browser tab.
Panel: camera motion (0 disables; default 0.6, or 0 with reduced-motion), sensitivity, field of view.
Losing focus or pointer lock pauses and clears held keys.

Tests (cloud): `npm test` 10/10 (speed, walls, sliding, jump, crates, steps, crouch gate, bad input,
100k random steps). Headless Chromium, WebGL2 and WebGPU: pointer lock, movement, blur pause,
relock, crouch, no console errors. WebGL2: mouse look, jump (peak 0.75 m), H key.
Simulation cost about 0.6 us per step.

## M3: two-client multiplayer
Run (Node 22.12+): `npm ci`, `npm run build`, then `npm run start:server` in one terminal and
`npm run dev:client` in another. Open http://localhost:5173 in two separate windows, side by side.
Latency test: add `?lag=150&jitter=30` (adds that much round trip; up to jitter/2 each way).
Other parameters: `server=URL|off`, `interp=ms` (remote delay, default 100).

Design: client sends inputs only (60/s); server simulates and sends snapshots at 30 Hz.
Local player is predicted and reconciled; remote players are interpolated 100 ms behind.
Protection: input validation, at most real-time input processing, 1 KB packet limit, 200 msg/s,
kick after 20 invalid packets. A dropped player's slot is held 10 s; the client rejoins after that.
This is not anti-cheat.

Measured (one cloud machine, loopback, two headless Chromium pages):
- server tick 30.0-30.1 Hz, p95 interval about 34 ms
- ping 1-10 ms (one-off 20 ms after reconnect); with lag=150 jitter=30: 184-252 ms
`npm test` 15/15, including two SDK clients: movement, bad packets, drop, reconnect, kick.
Browser test: join, see each other, lag, socket drop, server restart, no-server fallback.

## Known issues
- Never tested between two computers or over the internet.
- Server is not hosted, so the deployed site is single-player.
- Players do not collide with each other.
- A new id is given after page reload or a drop longer than the held slot.
- While reconnecting the local player is frozen.
- A hidden or minimised tab stops sending input.
- No measurement on a real GPU yet; feel not playtested with real mouse and keyboard.
- Below 10 FPS the local game runs in slow motion. Barrels collide as squares.
- Main JS chunk about 1.69 MB (423 kB gzip), over Vite's 500 kB warning.
- Visuals are placeholders.

## Next
Playtest two windows on the dev laptop. M4 (one weapon, server-validated hits) needs approval.

## Later
M5 rounds/teams/lobby (6-client load test), M6 accounts/stats, M7 first map, art, audio,
M8 deploy/optimize.

## Deployment
- Client: Cloudflare Worker `aao-khelte-hai` (static assets, wrangler.jsonc), auto-deploys on push to main.
  URL: https://aao-khelte-hai.aio-play0.workers.dev (build succeeded; page load not yet confirmed).
- Server: not hosted. To play online it needs an always-on Node 22+ host with wss,
  and `?server=wss://...` (or a build-time default) on the client.
