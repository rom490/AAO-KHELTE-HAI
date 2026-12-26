import assert from "node:assert/strict";
import { test } from "node:test";
import { LEVEL, PLAYER, SIM_DT, spawn, step } from "../dist/index.js";

const idle = { forward: 0, right: 0, yaw: 0, jump: false, crouch: false };
const run = (s, input, seconds, level = LEVEL, each) => {
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) { s = step(s, { ...idle, ...input }, level); each?.(s); }
  return s;
};
const speed = (s) => Math.hypot(s.vx, s.vz);
const inside = (s) => LEVEL.some((b) => {
  const h = s.crouched ? PLAYER.crouchHeight : PLAYER.height;
  const dx = Math.max(Math.abs(s.x - b.x) - b.w / 2, 0), dz = Math.max(Math.abs(s.z - b.z) - b.d / 2, 0);
  return Math.hypot(dx, dz) < PLAYER.radius - 0.01 && s.y < b.y + b.h - 0.01 && s.y + h > b.y + 0.01;
});

test("accelerates to top speed and stops", () => {
  let s = run(spawn(), { forward: 1 }, 0.5, []);
  assert.ok(Math.abs(speed(s) - PLAYER.speed) < 1e-6);
  s = run(s, {}, 0.2, []);
  assert.equal(speed(s), 0);
});
test("diagonal is not faster", () => {
  assert.ok(speed(run(spawn(), { forward: 1, right: 1 }, 0.5, [])) <= PLAYER.speed + 1e-6);
});
test("bad input cannot speed up or corrupt the state", () => {
  const s = run(spawn(), { forward: 1000, right: NaN, yaw: Infinity }, 0.5, []);
  assert.ok(speed(s) <= PLAYER.speed + 1e-6 && Number.isFinite(s.x) && Number.isFinite(s.z));
});
test("wall stops the player", () => {
  const s = run(spawn(1.5, 8), { forward: 1 }, 3);
  assert.ok(Math.abs(s.z - (10.8 - PLAYER.radius)) < 1e-6, `z=${s.z}`);
});
test("slides along a wall", () => {
  const s = run(spawn(1.5, 10), { forward: 1, right: 1 }, 1);
  assert.ok(s.x > 3 && s.z < 10.8);
});
test("jump reaches the expected height and lands", () => {
  let peak = 0;
  let s = step(spawn(), { ...idle, jump: true }, LEVEL);
  s = run(s, {}, 1.5, LEVEL, (p) => (peak = Math.max(peak, p.y)));
  assert.ok(peak > 0.7 && peak < 0.9, `peak=${peak}`);
  assert.ok(s.grounded && s.y === 0);
});
test("jumps onto a 0.7 m crate", () => {
  let s = step(spawn(2.3, 1.2), { ...idle, forward: 1, jump: true }, LEVEL);
  s = run(s, { forward: 1 }, 0.3);
  s = run(s, {}, 1);
  assert.ok(s.grounded && Math.abs(s.y - 0.7) < 1e-6, `y=${s.y} z=${s.z}`);
});
test("walks up steps but not up a crate", () => {
  let s = run(spawn(7, 0), { forward: 1 }, 1.1);
  assert.ok(Math.abs(s.y - 0.6) < 1e-6, `y=${s.y} z=${s.z}`);
  s = run(spawn(-6, 1.5), { forward: 1 }, 2);
  assert.equal(s.y, 0);
});
test("crouch gate blocks standing, passes crouched, keeps crouch underneath", () => {
  assert.ok(run(spawn(-7.3, -8), { forward: 1 }, 2).z < -6.2);
  let s = run(spawn(-7.3, -7), { forward: 1, crouch: true }, 0.55);
  assert.ok(Math.abs(s.z + 6) < 0.3, `z=${s.z}`);
  s = run(s, {}, 0.5);
  assert.ok(s.crouched, "stood up into the beam");
  s = run(s, { forward: 1 }, 2);
  assert.ok(s.z > -5 && !s.crouched);
});
test("random input never ends inside geometry or outside the area", () => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let s = spawn(), input = idle;
  for (let i = 0; i < 100_000; i++) {
    if (i % 40 === 0) input = { forward: Math.round(rand() * 2 - 1), right: Math.round(rand() * 2 - 1), yaw: rand() * 7, jump: rand() < 0.3, crouch: rand() < 0.2 };
    s = step(s, input, LEVEL);
    assert.ok(!inside(s), `inside geometry at step ${i}: ${JSON.stringify(s)}`);
    assert.ok(Math.abs(s.x) <= PLAYER.limitX && Math.abs(s.z) <= PLAYER.limitZ && s.y >= 0);
  }
});
