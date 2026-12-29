import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "@colyseus/sdk";
import { PLAYER, delayQueue, interpolate, parseInput, ROOM_NAME } from "@game/shared";
import { startServer } from "../dist/app.js";
import { PlayerSim } from "../dist/playerSim.js";
import { MAX_REWIND_MS, rewind } from "../dist/rewind.js";

const PORT = 2999;
// Never faster than 60 Hz: Node truncates 1000/60 to 16 ms, and the server queues the excess.
const INPUT_MS = 17;
const input = (seq, extra = {}) => ({ seq, forward: 0, right: 0, yaw: 0, pitch: 0, view: 0, jump: false, crouch: false, fire: false, reload: false, ads: false, use: false, ...extra });

test("parseInput rejects malformed packets and drops extra fields", () => {
  for (const bad of [null, 5, "x", {}, input(0), input(1.5), input(1, { forward: 2 }), input(1, { yaw: NaN }), input(1, { jump: 1 })]) {
    assert.equal(parseInput(bad), null);
  }
  assert.equal(parseInput(input(1, { x: 99, health: 1000 })).x, undefined);
});

test("flooding or replaying inputs does not move a player faster", () => {
  const sim = new PlayerSim(0, -8);
  let seq = 0;
  for (let tick = 0; tick < 60; tick++) { // 2 s at 30 Hz
    for (let i = 0; i < 20; i++) sim.push(input(++seq, { forward: 1 }));
    sim.push(input(1, { forward: 1 }));
    sim.update(1 / 30);
  }
  assert.ok(sim.state.z + 8 <= PLAYER.speed * 2.01, `moved ${sim.state.z + 8}`);
});

test("flooding fire inputs cannot beat the fire rate or the magazine", () => {
  const sim = new PlayerSim(0, -8);
  let seq = 0, shots = 0;
  const flood = (seconds) => {
    for (let tick = 0; tick < seconds * 30; tick++) {
      for (let i = 0; i < 20; i++) sim.push(input(++seq, { fire: true }));
      shots += sim.update(1 / 30).length;
    }
  };
  flood(2);
  assert.ok(shots <= 22, `${shots} shots in 2 s`);
  flood(10);
  assert.equal(shots, 30);
});

test("eliminated players cannot act until reset; freeze blocks movement and fire", () => {
  const sim = new PlayerSim(0, -8);
  assert.equal(sim.damage(70), false);
  assert.equal(sim.damage(70), true);
  sim.push(input(1, { fire: true }));
  assert.equal(sim.update(1 / 30).length, 0);
  sim.reset(0, -8);
  assert.deepEqual([sim.health, sim.fighter.gun.ammo], [100, 30]);
  sim.push(input(2, { forward: 1, fire: true }));
  assert.equal(sim.update(1 / 30, "freeze").length, 0);
  assert.equal(sim.state.z, -8);
});

test("lag compensation rewinds, but only within the limit", () => {
  const history = [0, 100, 200, 300, 400, 500, 600].map((time) => ({ time, x: time / 100, y: 0, z: 0, yaw: 0, crouched: false }));
  assert.equal(rewind(history, 450, 600).x, 4.5);
  assert.equal(rewind(history, 1, 600).x, (600 - MAX_REWIND_MS) / 100);
  assert.equal(rewind(history, 9999, 600).x, 6);
  assert.equal(rewind(history, 0, 600).x, 6);
});

test("interpolation blends, turns the short way and holds the ends", () => {
  const pose = (time, x, yaw) => ({ time, x, y: 0, z: 0, yaw, crouched: false });
  const buffer = [pose(0, 0, 3.1), pose(100, 1, -3.1)];
  const mid = interpolate(buffer, 50);
  assert.equal(mid.x, 0.5);
  assert.ok(Math.abs(Math.cos(mid.yaw) + 1) < 0.01);
  assert.equal(interpolate(buffer, 500).x, 1);
  assert.equal(interpolate([], 0), null);
});

test("latency queue delays and never reorders", () => {
  const values = [1, 0];
  const queue = delayQueue(100, 40, () => values.shift() ?? 0);
  const got = [];
  queue.push(0, () => got.push("a"));
  queue.push(1, () => got.push("b"));
  queue.flush(89); assert.deepEqual(got, []);
  queue.flush(90); assert.deepEqual(got, ["a", "b"]);
});

let server;
before(async () => {
  server = await startServer(PORT, "127.0.0.1", { freezeSeconds: 0.5, plantSeconds: 0.5, defuseSeconds: 0.5, endSeconds: 0.5, matchEndSeconds: 1, roundsToWin: 2 });
});
after(async () => { await server.gracefullyShutdown(false); setTimeout(() => process.exit(), 100); });

async function join() {
  const room = await new Client(`http://127.0.0.1:${PORT}`).joinOrCreate(ROOM_NAME);
  room.reconnection.minUptime = 0;
  const player = { room, snap: null, pong: null, seq: 0, left: null, shots: [] };
  room.onMessage("shot", (e) => player.shots.push(e));
  room.onMessage("snap", (s) => (player.snap = s));
  room.onMessage("pong", (p) => (player.pong = p));
  room.onLeave((code) => (player.left = code));
  player.me = () => player.snap.players.find((p) => p.id === room.sessionId);
  player.other = (o) => player.snap?.players.find((p) => p.id === o.room.sessionId);
  player.walk = async (ms, extra) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { room.send("input", input(++player.seq, extra)); await sleep(INPUT_MS); }
  };
  return player;
}

test("two clients: authoritative movement, bad packets, drop, reconnect, leave", async () => {
  const a = await join(), b = await join();
  await sleep(300);
  assert.equal(a.room.roomId, b.room.roomId);
  assert.equal(a.snap.players.length, 2);
  assert.notEqual(a.me().slot, b.me().slot);

  const start = b.other(a);
  await a.walk(1000, { forward: 1, yaw: 0.5, x: 500, health: 999 });
  await sleep(300);
  const moved = b.other(a);
  const distance = Math.hypot(moved.x - start.x, moved.z - start.z);
  assert.ok(distance > 2.5 && distance < 4.5, `distance ${distance}`);
  assert.equal(moved.yaw, 0.5);
  assert.equal(moved.health, 100, "client-supplied health is ignored");
  assert.equal(a.snap.ack, a.seq);

  for (let i = 0; i < 3; i++) { a.room.send("input", { seq: "x" }); a.room.send("teleport", { x: 0 }); a.room.send("ping", "no"); }
  a.room.send("ping", Date.now());
  await sleep(2000);
  assert.equal(a.left, null);
  console.log(`# loopback: tick ${a.pong.tickHz.toFixed(2)} Hz, p95 ${a.pong.tickP95.toFixed(1)} ms`);
  assert.ok(a.pong.tickHz > 27 && a.pong.tickHz < 33);

  const id = a.room.sessionId;
  a.room.connection.transport.ws.close();
  await sleep(80);
  assert.equal(b.other(a)?.connected, false, "slot should be held while dropped");
  await sleep(2000);
  assert.equal(a.room.sessionId, id);
  assert.equal(b.other(a).connected, true);
  await a.walk(300, { forward: -1 });
  await sleep(200);
  assert.equal(a.snap.ack, a.seq);

  for (let i = 0; i < 25; i++) b.room.send("input", null);
  await sleep(500);
  assert.equal(b.left, 4002, "invalid packets should kick");
  assert.equal(a.snap.players.length, 1, "kicked player must not keep a slot");
  await a.room.leave();
});

test("two clients play a full match: walk, shoot, plant, defuse", async () => {
  const a = await join(), b = await join();
  await sleep(300);
  assert.deepEqual([a.me().team, b.me().team], ["a", "b"]);
  const match = () => a.snap.match;
  const until = async (test, label) => {
    for (let i = 0; i < 300 && !test(); i++) await sleep(20);
    assert.ok(test(), label);
  };
  // Steer by the server's own snapshots, round the cover walls.
  const walkTo = async (player, x, z) => {
    for (let i = 0; i < 900; i++) {
      const me = player.me(), dx = x - me.x, dz = z - me.z, distance = Math.hypot(dx, dz);
      if (distance < 0.25) break;
      player.room.send("input", input(++player.seq, { forward: Math.min(1, distance), yaw: Math.atan2(dx, dz) }));
      await sleep(INPUT_MS);
    }
    await player.walk(200);
  };
  const approach = async () => { await walkTo(a, 8.5, -9.6); await walkTo(a, 8.5, 9); await walkTo(a, 0.6, 8.6); };
  const start = async () => { a.room.send("ready", true); b.room.send("ready", true); await until(() => match().phase === "live", "round live"); };

  // Round 1: shoot the defender.
  await start();
  a.room.send("hit", { target: b.room.sessionId, damage: 999 });
  a.room.send("team", "b");
  await approach();
  assert.equal(b.me().health, 100, "a claimed hit must do nothing");
  assert.equal(a.me().team, "a", "no team change mid-match");
  const dx = b.me().x - a.me().x, dz = b.me().z - a.me().z;
  const aim = { yaw: Math.atan2(dx, dz), pitch: Math.atan2(0.65, Math.hypot(dx, dz)), ads: true };
  await a.walk(300, aim);
  a.room.send("input", input(++a.seq, { ...aim, fire: true }));
  await a.walk(200, aim);
  assert.equal(b.me().health, 75);
  assert.deepEqual([a.shots[0].target, a.shots[0].surface], [b.room.sessionId, "body"]);
  // Fire only until the round ends; the short end pause respawns everyone.
  for (let i = 0; i < 40 && match().score.a === 0; i++) await a.walk(50, { ...aim, fire: true });
  assert.equal(match().score.a, 1, "attackers win by elimination");
  assert.deepEqual([a.me().kills, b.me().deaths, b.me().health], [1, 1, 0]);

  // Round 2: respawned, plant, then the defender defuses.
  await until(() => match().phase === "live" && match().round === 2, "round 2");
  assert.deepEqual([b.me().health, a.snap.gun.ammo], [100, 30]);
  assert.ok(Math.abs(a.me().z + 9.6) < 0.1, "back at spawn");
  await approach();
  await a.walk(900, { use: true });
  assert.equal(match().phase, "planted");
  await walkTo(b, match().bomb.x, match().bomb.z + 0.9);
  await b.walk(900, { use: true });
  assert.equal(match().score.b, 1);

  // Round 3 decides it; a leaving team cancels.
  await until(() => match().phase === "live" && match().round === 3, "round 3");
  await b.room.leave();
  await until(() => match().phase === "lobby", "cancelled");
  await a.room.leave();
});

test("ten clients fill one 5v5 room, an eleventh opens another", async () => {
  await sleep(300);
  const players = [];
  for (let i = 0; i < 10; i++) players.push(await join());
  const extra = await join();
  await sleep(300);
  assert.equal(new Set(players.map((p) => p.room.roomId)).size, 1);
  assert.notEqual(extra.room.roomId, players[0].room.roomId);
  const teams = players[0].snap.players.map((p) => p.team);
  assert.deepEqual([teams.filter((t) => t === "a").length, teams.length], [5, 10]);
  players.forEach((p) => p.room.send("ready", true));
  await sleep(1000);
  assert.equal(players[0].snap.match.phase, "live");
  await Promise.all(players.map((p) => p.walk(3000, { forward: 1 })));
  players[0].room.send("ping", 1);
  await sleep(300);
  const { tickHz, tickP95 } = players[0].pong;
  console.log(`# 10 clients: tick ${tickHz.toFixed(2)} Hz, p95 ${tickP95.toFixed(1)} ms, snapshot ${JSON.stringify(players[0].snap).length} B as JSON`);
  assert.ok(tickHz > 27);
  await Promise.all([...players, extra].map((p) => p.room.leave()));
});
