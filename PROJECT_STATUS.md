# AAO KHELTE HAI: status (2026-12-29, M5)

Standalone desktop-browser tactical FPS (up to 5v5), bodycam-inspired. No reused BODYCAM content.

## Architecture
- client/: TypeScript, Vite, @babylonjs/core 9.40; WebGPU with WebGL2 fallback
  - engine.ts, scene.ts, textures.ts (procedural placeholders), effects.ts (presets), panel.ts, main.ts (stats, benchmark)
- server/: Node, @colyseus/core + ws-transport 0.18, 127.0.0.1:2567 (HOST/PORT override)
  - matchRoom.ts (room "match", max 10, 30 Hz), match.ts (round rules), playerSim.ts (authoritative movement)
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

## M4: one test rifle
Controls: left mouse fire, right mouse aim, R reload. Firing with rounds left cancels a reload.
Data in shared/weapon.ts: 600 rpm, 30 + 90 rounds, 2.2 s reload, 25 body / 70 head.
Shared: weapon.ts (state, recoil), combat.ts (step, ray hits). Server: rewind.ts (lag
compensation, max 400 ms), health, respawn after 3 s. Client: viewModel.ts, impacts.ts,
audio.ts (synthesized placeholders), hud.ts. All art is primitives. Protocol version 2.
The client sends fire/reload/aim buttons only. Offline (hosted site) has one static practice target.

Tests (cloud): `npm test` 26/26 (fire rate, empty magazine, reload and interruption, recoil,
flooding, claimed hits ignored, damage, death, respawn, rewind limit). Headless browser: fire,
reload, interrupt, aim, two clients hit each other with and without lag=150&jitter=30.

## M5: tactical match loop
Mode: simple Search and Destroy (assumed; not formally picked by the owner).
- Teams A and B, auto-balanced, max 5 each. Ready: Enter or button. Switch team: T (lobby only).
- Starts when both teams have at least 1 player and everyone is ready.
- Freeze 5 s, round 115 s, no respawn. First to 5 rounds; sides swap after round 4.
- Any attacker plants by holding E still at the yellow ring (3 s); bomb 40 s. Defuse: hold E within 1.5 m (5 s).
- Attackers win: defenders eliminated or bomb explodes. Defenders win: attackers eliminated
  (before a plant), time runs out, or defuse.
- Server decides timer, plant, defuse, damage, eliminations and result. Friendly fire off.
- Mid-match joiners watch until the next round. A team with nobody left cancels the match.
- HUD: score, timer, alive counts, prompt, progress bar; scoreboard on Tab. Protocol version 3.
- Rules in shared/rules.ts. Server overrides: MIN_PER_TEAM, ROUNDS_TO_WIN, ROUND_SECONDS.

Test alone: start server and client, open two windows, Ready in both.

Tests (cloud): `npm test` 35/35 (rules, a two-client match including plant and defuse,
10 clients in one room, 11th in another). 10 SDK clients: tick 30.06 Hz, p95 34.0 ms,
snapshot about 2.4 kB as JSON. Headless browser, two pages: lobby, ready, freeze blocks
movement, live movement, scoreboard, offline mode. Plant and defuse were not driven through the browser.

## Known issues
- Handling and sound not playtested with a real mouse and speakers.
- Spread and recoil are predictable by design, so a modified client could cancel them. Not anti-cheat.
- A client can pick any rewind time within 400 ms.
- You can be hit up to 400 ms after moving behind cover.
- Since M3: after a network stall over 200 ms the server can stay behind on a player's inputs
  (measured: 300 ms after a 500 ms stall; cap 500 ms) while they keep sending. Fix proposed, not approved.
- Muzzle flash is mostly hidden by the rifle while aiming.
- No death animation or spectator camera. No bomb carrier. Greybox map. No bots.
- Every client receives all positions, so a modified client could see through walls.
- Never tested between two computers. Server not hosted, so the live site is single-player.
- No measurement on a real GPU yet. Below 10 FPS the game runs in slow motion.
- Hidden tabs stop sending input. Players do not collide. Barrels collide as squares.
- Main JS chunk about 1.73 MB (438 kB gzip), over Vite's 500 kB warning.

## Next
Playtest a match. Decide server hosting (Durable Objects port would be an architecture change).
M6 accounts/stats needs approval.

## Later
M7 first map, art, audio, M8 deploy/optimize.

## Deployment
- Client: Cloudflare Worker `aao-khelte-hai` (static assets, wrangler.jsonc), auto-deploys on push to main.
  URL: https://aao-khelte-hai.aio-play0.workers.dev (build succeeded; page load not yet confirmed).
- Server: not hosted. To play online it needs an always-on Node 22+ host with wss,
  and `?server=wss://...` (or a build-time default) on the client.
