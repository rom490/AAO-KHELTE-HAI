import assert from "node:assert/strict";
import { test } from "node:test";
import { LEVEL, RIFLE, SIM_DT, newGun, spawn, stepFighter, stepGun, trace } from "../dist/index.js";

const idle = { fire: false, reload: false, ads: false };
function run(gun, trigger, seconds) {
  let fired = 0, dry = 0;
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    const r = stepGun(gun, { ...idle, ...trigger }, SIM_DT);
    gun = r.gun; fired += r.fired; dry += r.dry;
  }
  return { gun, fired, dry };
}

test("fire rate is 600 rpm", () => assert.equal(run(newGun(), { fire: true }, 1).fired, 10));
test("magazine empties, then only dry clicks", () => {
  const r = run(newGun(), { fire: true }, 4);
  assert.equal(r.fired, RIFLE.magazine);
  assert.equal(r.gun.ammo, 0);
  assert.ok(r.dry > 0);
});
test("reload moves ammo only when it completes", () => {
  const empty = run(newGun(), { fire: true }, 4).gun;
  let r = run(run(empty, { reload: true }, SIM_DT).gun, {}, RIFLE.reloadSeconds - 0.1);
  assert.equal(r.gun.ammo, 0);
  r = run(r.gun, {}, 0.2);
  assert.deepEqual([r.gun.ammo, r.gun.reserve], [30, 60]);
});
test("firing with rounds left interrupts a reload without moving ammo", () => {
  let gun = run(newGun(), { fire: true }, 1).gun;
  gun = run(gun, { reload: true }, 1).gun;
  assert.ok(gun.reload > 0);
  const r = run(gun, { fire: true }, 0.05);
  assert.deepEqual([r.gun.reload, r.gun.ammo, r.gun.reserve, r.fired], [0, 19, 90, 1]);
});
test("cannot fire an empty gun mid-reload; full gun ignores reload; reserve runs out", () => {
  const empty = run(newGun(), { fire: true }, 4).gun;
  assert.equal(run(run(empty, { reload: true }, SIM_DT).gun, { fire: true }, 1).fired, 0);
  assert.equal(run(newGun(), { reload: true }, 1).gun.reload, 0);
  const last = run({ ...newGun(), ammo: 0, reserve: 5 }, { reload: true }, 3).gun;
  assert.deepEqual([last.ammo, last.reserve], [5, 0]);
});
test("recoil builds up and recovers", () => {
  let f = { move: spawn(), gun: newGun() };
  const input = { forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, fire: true, reload: false, ads: true };
  const shots = [];
  for (let i = 0; i < 60; i++) {
    const r = stepFighter(f, input, LEVEL, SIM_DT); f = r.fighter;
    if (r.shot) shots.push(r.shot.direction);
  }
  assert.ok(shots.at(-1)[1] > shots[0][1] + 0.03, "muzzle should climb");
  assert.ok(f.gun.kickUp > 0.04);
  assert.ok(run(f.gun, {}, 1).gun.kickUp < 0.001);
});
test("shots hit head or body, and walls block them", () => {
  const target = { id: "b", x: 0, y: 0, z: 0, crouched: false };
  const shot = (y, z = -3) => ({ origin: [0, y, z], direction: [0, 0, 1] });
  assert.equal(trace(shot(1.0), [], [target]).surface, "body");
  assert.equal(trace(shot(1.65), [], [target]).surface, "head");
  assert.equal(trace(shot(2.0), [], [target]).target, null);
  const wall = [{ kind: "concrete", x: 0, y: 0, z: -1, w: 2, h: 3, d: 0.2 }];
  assert.deepEqual([trace(shot(1), wall, [target]).surface, trace(shot(1), wall, [target]).target], ["world", null]);
});
