import type { Impact, Vec } from "./combat.js";
import type { MoveInput, MoveState } from "./movement.js";
import type { MatchState, Team } from "./rules.js";
import type { GunState, Trigger } from "./weapon.js";

export const ROOM_NAME = "match";
export const MAX_PLAYERS = 10;

/** Client → server: "input" (one per step), "ready", "team" and "ping". Never positions, hits or health. */
export interface InputMessage extends Omit<MoveInput, "ads">, Trigger {
  seq: number;
  pitch: number;
  /** plant or defuse */
  use: boolean;
  /** server time of the remote players on screen; the server bounds how far it rewinds */
  view: number;
}

export interface PlayerSnapshot extends MoveState { id: string; slot: number; yaw: number; connected: boolean; health: number; team: Team; ready: boolean; number: number; kills: number; deaths: number }

/** Server → client "snap": `time` is server ms, `ack` the last input applied for the receiver. */
export interface Snapshot { time: number; ack: number; players: PlayerSnapshot[]; gun: GunState; match: MatchState }

/** Server → all "shot": the authoritative result of one round. */
export interface ShotEvent extends Impact { shooter: string; origin: Vec; killed: boolean }

export interface Pong { t: number; tickHz: number; tickP95: number }

/** Returns a clean input, or null for anything malformed. */
export function parseInput(raw: unknown): InputMessage | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  const number = (v: unknown, limit: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit;
  if (!Number.isSafeInteger(m.seq) || (m.seq as number) < 1) return null;
  if (!number(m.forward, 1) || !number(m.right, 1) || !number(m.yaw, 100)) return null;
  if (!number(m.pitch, 1.6) || !number(m.view, 1e12) || m.view < 0) return null;
  const { jump, crouch, fire, reload, ads, use } = m;
  if (typeof jump !== "boolean" || typeof crouch !== "boolean" || typeof fire !== "boolean") return null;
  if (typeof reload !== "boolean" || typeof ads !== "boolean" || typeof use !== "boolean") return null;
  return { seq: m.seq as number, forward: m.forward, right: m.right, yaw: m.yaw, pitch: m.pitch, view: m.view, jump, crouch, fire, reload, ads, use };
}

export interface Pose { time: number; x: number; y: number; z: number; yaw: number; crouched: boolean }

/** Pose at `time` from a time-ordered buffer. Holds the ends instead of extrapolating. */
export function interpolate(buffer: readonly Pose[], time: number): Pose | null {
  if (!buffer.length) return null;
  const next = buffer.findIndex((p) => p.time > time);
  if (next === -1) return buffer[buffer.length - 1];
  if (next === 0) return buffer[0];
  const a = buffer[next - 1], b = buffer[next];
  const k = (time - a.time) / (b.time - a.time);
  const mix = (from: number, to: number) => from + (to - from) * k;
  const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return { time, x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), yaw: a.yaw + turn * k, crouched: b.crouched };
}

/**
 * Test-only latency: each direction gets rtt/2 plus random jitter.
 * Order is preserved, as it is on a WebSocket.
 */
export function delayQueue(rtt: number, jitter: number, random = Math.random) {
  const queue: { at: number; run: () => void }[] = [];
  let last = 0;
  return {
    push(now: number, run: () => void) {
      if (rtt <= 0 && jitter <= 0) return run();
      last = Math.max(last, now + rtt / 2 + random() * jitter);
      queue.push({ at: last, run });
    },
    flush(now: number) {
      while (queue.length && queue[0].at <= now) queue.shift()!.run();
    },
    clear: () => { queue.length = 0; },
  };
}
