import type { Box } from "./level.js";

export const SIM_DT = 1 / 60;
export const PLAYER = {
  radius: 0.35,
  height: 1.8, crouchHeight: 1.2,
  eye: 1.65, crouchEye: 1.05,
  speed: 3.8, crouchSpeed: 1.8,
  accel: 30, decel: 36, airAccel: 6,
  jumpSpeed: 4, gravity: 9.81,
  stepHeight: 0.25,
  /** half extent of the playable square, a safety net behind the walls */
  limitX: 9.8, limitZ: 11.4,
};

export interface MoveInput {
  forward: number; // -1..1
  right: number; // -1..1
  yaw: number; // radians
  jump: boolean;
  crouch: boolean;
  /** aiming down sights: slower */
  ads?: boolean;
}

export interface MoveState {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  grounded: boolean;
  crouched: boolean;
}

export const spawn = (x = 0, z = -7): MoveState =>
  ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, grounded: true, crouched: false });

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const finite = (v: number) => (Number.isFinite(v) ? v : 0);

/** Horizontal offset from the box to the point, and whether the player's circle overlaps it. */
function footprint(b: Box, x: number, z: number) {
  const dx = x - clamp(x, b.x - b.w / 2, b.x + b.w / 2);
  const dz = z - clamp(z, b.z - b.d / 2, b.z + b.d / 2);
  return { dx, dz, overlaps: dx * dx + dz * dz < PLAYER.radius ** 2 - 1e-9 };
}

/** One fixed step. Pure and deterministic; input is sanitised so a server can reuse it. */
export function step(prev: MoveState, input: MoveInput, level: readonly Box[], dt = SIM_DT): MoveState {
  const s = { ...prev };
  const headroom = () => level.every(
    (b) => !footprint(b, s.x, s.z).overlaps || b.y >= s.y + PLAYER.height || b.y + b.h <= s.y + 1e-6,
  );
  s.crouched = input.crouch || (prev.crouched && !headroom());
  const height = s.crouched ? PLAYER.crouchHeight : PLAYER.height;

  // Horizontal velocity: diagonal input is not faster than straight.
  let f = clamp(finite(input.forward), -1, 1);
  let r = clamp(finite(input.right), -1, 1);
  const length = Math.hypot(f, r);
  if (length > 1) { f /= length; r /= length; }
  const yaw = finite(input.yaw);
  const speed = (s.crouched ? PLAYER.crouchSpeed : PLAYER.speed) * (input.ads ? 0.6 : 1);
  const tx = (Math.sin(yaw) * f + Math.cos(yaw) * r) * speed;
  const tz = (Math.cos(yaw) * f - Math.sin(yaw) * r) * speed;
  if (s.grounded || length > 0) {
    const rate = !s.grounded ? PLAYER.airAccel : length > 0 ? PLAYER.accel : PLAYER.decel;
    const gap = Math.hypot(tx - s.vx, tz - s.vz);
    const k = gap > 0 ? Math.min(1, (rate * dt) / gap) : 0;
    s.vx += (tx - s.vx) * k;
    s.vz += (tz - s.vz) * k;
  }

  if (input.jump && s.grounded && !s.crouched) { s.vy = PLAYER.jumpSpeed; s.grounded = false; }

  // Horizontal move, then push out of anything too tall to step onto.
  const climb = s.grounded ? PLAYER.stepHeight : 0.02;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  for (let pass = 0; pass < 2; pass++) {
    for (const b of level) {
      if (b.y + b.h <= s.y + climb || b.y >= s.y + height) continue;
      const { dx, dz, overlaps } = footprint(b, s.x, s.z);
      if (!overlaps) continue;
      let nx: number, nz: number, depth: number;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-9) {
        nx = dx / dist; nz = dz / dist; depth = PLAYER.radius - dist;
      } else {
        // Centre is inside the box: leave by the nearest face.
        const px = b.w / 2 - Math.abs(s.x - b.x), pz = b.d / 2 - Math.abs(s.z - b.z);
        nx = px < pz ? Math.sign(s.x - b.x) || 1 : 0;
        nz = px < pz ? 0 : Math.sign(s.z - b.z) || 1;
        depth = Math.min(px, pz) + PLAYER.radius;
      }
      s.x += nx * depth;
      s.z += nz * depth;
      const into = s.vx * nx + s.vz * nz;
      if (into < 0) { s.vx -= into * nx; s.vz -= into * nz; }
    }
  }
  s.x = clamp(s.x, -PLAYER.limitX, PLAYER.limitX);
  s.z = clamp(s.z, -PLAYER.limitZ, PLAYER.limitZ);

  // Vertical move.
  s.vy -= PLAYER.gravity * dt;
  let y = s.y + s.vy * dt;
  let floor = 0;
  for (const b of level) {
    if (!footprint(b, s.x, s.z).overlaps) continue;
    const top = b.y + b.h;
    if (top <= s.y + climb + 1e-6) floor = Math.max(floor, top);
    else if (s.vy > 0 && b.y >= s.y + height - 1e-6 && y + height > b.y) { y = b.y - height; s.vy = 0; }
  }
  const snap = prev.grounded && s.vy <= 0 && s.y - floor <= PLAYER.stepHeight;
  s.grounded = s.vy <= 0 && (y <= floor || snap);
  if (s.grounded) { y = floor; s.vy = 0; }
  s.y = y;
  return s;
}
