import type { Box } from "./level.js";
import { PLAYER, step, type MoveInput, type MoveState } from "./movement.js";
import { RIFLE, kick, stepGun, type GunState, type Trigger } from "./weapon.js";

export type Vec = [number, number, number];
export interface Shot { origin: Vec; direction: Vec }
export interface Fighter { move: MoveState; gun: GunState }
export interface Target { id: string; x: number; y: number; z: number; crouched: boolean }
export type Surface = "world" | "body" | "head";
export interface Impact { point: Vec; surface: Surface | null; target: string | null }

export const MAX_HEALTH = 100;

/** Deterministic value in [-1, 1], so prediction and server agree on spread. */
const scatter = (n: number) => {
  const v = Math.sin(n * 91.17) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};

/** Movement and weapon for one step. `shot` is set when a round was fired. */
export function stepFighter(prev: Fighter, input: MoveInput & Trigger & { pitch: number }, level: readonly Box[], dt: number) {
  const move = step(prev.move, input, level, dt);
  const result = stepGun(prev.gun, input, dt);
  let gun = result.gun;
  let shot: Shot | null = null;
  if (result.fired) {
    const moving = Math.min(1, Math.hypot(move.vx, move.vz) / PLAYER.speed) + (move.grounded ? 0 : 1);
    const spread = RIFLE.spread.hip + (RIFLE.spread.ads - RIFLE.spread.hip) * gun.ads + RIFLE.spread.moving * moving;
    const yaw = input.yaw + gun.kickRight + scatter(gun.total) * spread;
    const pitch = input.pitch - gun.kickUp + scatter(gun.total + 0.5) * spread;
    shot = {
      origin: [move.x, move.y + (move.crouched ? PLAYER.crouchEye : PLAYER.eye), move.z],
      direction: [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)],
    };
    gun = kick(gun);
  }
  return { fighter: { move, gun }, shot, dry: result.dry };
}

/** Distance along the ray to an axis-aligned box, or Infinity. */
function rayBox(o: Vec, d: Vec, min: Vec, max: Vec) {
  let near = 0, far = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return Infinity;
      continue;
    }
    const a = (min[i] - o[i]) / d[i], b = (max[i] - o[i]) / d[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

/** Nearest thing the shot hits: level, ground or a target's head or body. */
export function trace(shot: Shot, level: readonly Box[], targets: readonly Target[]): Impact {
  const { origin: o, direction: d } = shot;
  let distance = d[1] < -1e-9 ? Math.min(RIFLE.range, -o[1] / d[1]) : RIFLE.range;
  let surface: Surface | null = distance < RIFLE.range ? "world" : null;
  let target: string | null = null;
  const consider = (t: number, s: Surface, id: string | null) => {
    if (t < distance) { distance = t; surface = s; target = id; }
  };
  for (const b of level) {
    consider(rayBox(o, d, [b.x - b.w / 2, b.y, b.z - b.d / 2], [b.x + b.w / 2, b.y + b.h, b.z + b.d / 2]), "world", null);
  }
  for (const p of targets) {
    const height = p.crouched ? PLAYER.crouchHeight : PLAYER.height;
    const r = PLAYER.radius;
    consider(rayBox(o, d, [p.x - r, p.y, p.z - r], [p.x + r, p.y + height - 0.34, p.z + r]), "body", p.id);
    consider(rayBox(o, d, [p.x - 0.17, p.y + height - 0.34, p.z - 0.17], [p.x + 0.17, p.y + height, p.z + 0.17]), "head", p.id);
  }
  return { point: [o[0] + d[0] * distance, o[1] + d[1] * distance, o[2] + d[2] * distance], surface, target };
}
