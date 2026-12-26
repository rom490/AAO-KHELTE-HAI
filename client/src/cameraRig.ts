import type { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { PLAYER, type MoveState } from "@game/shared";

// Hard comfort limits at 100% motion.
const BOB_Y = 0.028, BOB_X = 0.018, ROLL = 0.012, DIP = 0.07;

/** Presentation only: reads movement state, never changes it. */
export function createCameraRig(camera: FreeCamera) {
  let eye = PLAYER.eye;
  let phase = 0, amount = 0, roll = 0, dip = 0, fall = 0;

  return (prev: MoveState, next: MoveState, alpha: number, look: { yaw: number; pitch: number }, motion: number, dt: number) => {
    const mix = (a: number, b: number) => a + (b - a) * alpha;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const speed = next.grounded ? Math.hypot(next.vx, next.vz) : 0;

    eye += ((next.crouched ? PLAYER.crouchEye : PLAYER.eye) - eye) * ease(14);
    amount += (Math.min(1, speed / PLAYER.speed) - amount) * ease(8);
    phase += speed * dt * 2.3;
    if (next.grounded && !prev.grounded) dip = Math.min(1, -fall / 6);
    fall = next.vy;
    dip *= Math.exp(-9 * dt);
    const strafe = (next.vx * Math.cos(look.yaw) - next.vz * Math.sin(look.yaw)) / PLAYER.speed;
    roll += (-strafe * ROLL - roll) * ease(10);

    const side = Math.sin(phase) * BOB_X * amount * motion;
    camera.position.set(
      mix(prev.x, next.x) + Math.cos(look.yaw) * side,
      mix(prev.y, next.y) + eye + (Math.sin(phase * 2) * BOB_Y * amount - dip * DIP) * motion,
      mix(prev.z, next.z) - Math.sin(look.yaw) * side,
    );
    camera.rotation.set(look.pitch, look.yaw, (roll + Math.sin(phase) * ROLL * 0.4 * amount) * motion);
  };
}
