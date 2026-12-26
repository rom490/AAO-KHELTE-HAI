# AAO KHELTE HAI: status (2026-12-26, M2)

Standalone desktop-browser 3v3 tactical FPS, bodycam-inspired. No reused BODYCAM content.

## Architecture
- client/: TypeScript, Vite, @babylonjs/core 9.40; WebGPU with WebGL2 fallback
  - engine.ts, scene.ts, textures.ts (procedural placeholders), effects.ts (presets), panel.ts, main.ts (stats, benchmark)
- server/: Node, @colyseus/core + ws-transport 0.18, 127.0.0.1:2567 (PORT overrides), no rooms yet
- shared/: constants, level.ts (test area: rendering and collision), movement.ts (pure fixed-step
  60 Hz simulation, reusable by the server), test/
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

## Known issues
- No measurement on a real GPU yet (M1 benchmark still pending), so no FPS target is confirmed.
- Not tested with a real keyboard and mouse, a real Esc press, or desktop Chrome, Edge or Firefox.
- Movement feel has not been playtested.
- Below 10 FPS the game runs in slow motion (frame time is capped).
- Barrels collide as squares.
- Main JS chunk about 1.45 MB (354 kB gzip), over Vite's 500 kB warning.
- Visuals are placeholders: flat geometry, procedural textures, no baked lighting.
- Server has no rooms; client does not connect to it (M3).

## Next
Playtest M2 and run the benchmark on the dev laptop. M3 authoritative networking needs approval.

## Later
M4 one weapon, M5 rounds/teams/lobby (6-client load test), M6 accounts/stats,
M7 first map, art, audio, M8 deploy/optimize.

## Deployment
- Client: Cloudflare Worker `aao-khelte-hai` (static assets, wrangler.jsonc), auto-deploys on push to main.
  URL: https://aao-khelte-hai.aio-play0.workers.dev (build succeeded; page load not yet confirmed).
- Server: not hosted. Before M3 goes online it needs an always-on Node 22+ host with wss,
  and a configurable bind address (now 127.0.0.1).
