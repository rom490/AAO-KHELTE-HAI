# AAO KHELTE HAI: status (2026-12-26, M1)

Standalone desktop-browser 3v3 tactical FPS, bodycam-inspired. No reused BODYCAM content.

## Architecture
- client/: TypeScript, Vite, @babylonjs/core 9.40; WebGPU with WebGL2 fallback
  - engine.ts, scene.ts, textures.ts (procedural placeholders), effects.ts (presets), panel.ts, main.ts (stats, benchmark)
- server/: Node, @colyseus/core + ws-transport 0.18, 127.0.0.1:2567 (PORT overrides), no rooms yet
- shared/: protocol types, constants, pure utilities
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
npm ci | npm run build | npm run start:server | npm run dev:client
(the benchmark needs only the client; add ?engine=webgl2 to force the fallback; H hides the panel)

## Measurements (cloud, software rendering, NOT representative of real GPUs)
1280x720, medium: WebGL2 8 FPS, first frame 949 ms; WebGPU 4 FPS, first frame 887 ms.
35 draw calls, 890 triangles. First-frame time is from localhost.

## Known issues
- No measurement on a real GPU yet, so no FPS target is confirmed and bottlenecks are unknown.
- Tested in headless Chromium only; Chrome, Edge and Firefox on a desktop are untested.
- Headless Chromium cannot display WebGPU; its frame was verified by engine pixel readback.
- Main JS chunk 1.44 MB (351 kB gzip), over Vite's 500 kB warning.
- Visuals are placeholders: flat geometry, procedural textures, no baked lighting.
- Server has no rooms; client does not connect to it (M3).

## Next
Run the benchmark on the dev laptop (low/medium/high), then decide the visual target.
M2 movement/camera needs approval.

## Later
M3 authoritative networking, M4 one weapon, M5 rounds/teams/lobby (6-client load test),
M6 accounts/stats, M7 first map, art, audio, M8 deploy/optimize.

## Deployment
- Client: Cloudflare Worker `aao-khelte-hai` (static assets, wrangler.jsonc), auto-deploys on push to main.
  URL: https://aao-khelte-hai.aio-play0.workers.dev (build succeeded; page load not yet confirmed).
- Server: not hosted. Before M3 goes online it needs an always-on Node 22+ host with wss,
  and a configurable bind address (now 127.0.0.1).
