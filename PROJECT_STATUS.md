# AAO KHELTE HAI: status (2026-12-26)

Standalone desktop-browser 3v3 tactical FPS, bodycam-inspired. No reused BODYCAM content.

## Architecture
- client/: TypeScript, Vite, @babylonjs/core 9.40 (empty scene, WebGL2)
- server/: Node, @colyseus/core + ws-transport 0.18, 127.0.0.1:2567 (PORT overrides), no rooms yet
- shared/: protocol types, constants, pure utilities
- Supabase only at the accounts milestone. Cloudflare Pages for the client.

## Rules
Budget 0 INR. One milestone at a time, with approval. Ask before paid services,
major architecture changes or destructive operations. Test before push.

## Completed
- M0 skeleton with Babylon.js and Colyseus. On cloud Linux (Node 22.24): npm ci, build,
  server start (HTTP 200) and client dev/preview in headless Chromium all passed.

## Commands
npm ci | npm run build | npm run start:server | npm run dev:client
(build first; run server and client in separate terminals)

## Known issues
- Not yet tested on the dev laptop (i7-13620H, RTX 4050 6GB, 16GB).
- No rooms, game state or client-server connection yet (M3).
- Vite warns: main JS chunk 703 kB (169 kB gzip), over the 500 kB limit.
- Rendering tested in headless Chromium only; GPU performance not measured.

## Next
M1: graphics benchmark room with bodycam effects, target 60 FPS at 1080p,
with quality settings for weaker GPUs. Needs approval.

## Later
M2 movement/camera, M3 authoritative networking, M4 one weapon, M5 rounds/teams/lobby
(6-client load test), M6 accounts/stats, M7 first map, art, audio, M8 deploy/optimize.
