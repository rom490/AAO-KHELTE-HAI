import {
  LEVEL, MAX_HEALTH, SIM_DT, newGun, restrict, spawn, stepFighter,
  type Fighter, type InputMessage, type Phase, type Shot,
} from "@game/shared";

const MAX_QUEUE = 30;
const MAX_CREDIT = 12; // largest burst accepted after network jitter, in steps
const STARVE_SECONDS = 0.5;

/**
 * Authoritative movement for one player. Inputs are applied no faster than real time,
 * so sending more of them does not move a player faster.
 */
export class PlayerSim {
  fighter: Fighter;
  health = MAX_HEALTH;
  yaw = 0;
  ack = 0;
  private pitch = 0;
  private lastSeq = 0;
  private queue: InputMessage[] = [];
  private credit = 0;
  private starved = 0;
  /** holding use, standing still and not shooting */
  using = false;

  constructor(x: number, z: number) {
    this.fighter = { move: spawn(x, z), gun: newGun() };
  }

  get state() {
    return this.fighter.move;
  }

  /** Fresh health and ammunition at a spawn point. */
  reset(x: number, z: number) {
    this.health = MAX_HEALTH;
    this.using = false;
    this.fighter = { move: spawn(x, z), gun: newGun() };
  }

  /** Out until the next round. */
  eliminate() {
    this.health = 0;
    this.using = false;
  }

  push(input: InputMessage) {
    if (input.seq <= this.lastSeq) return;
    this.lastSeq = input.seq;
    this.queue.push(input);
    if (this.queue.length > MAX_QUEUE) this.queue.shift();
  }

  clear() {
    this.queue.length = 0;
  }

  /** Returns true when this damage killed the player. */
  damage(amount: number) {
    if (this.health <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    if (this.health === 0) this.using = false;
    return this.health === 0;
  }

  /** Applies queued inputs and returns the rounds fired, for the room to resolve. */
  update(seconds: number, phase: Phase = "live") {
    const shots: (Shot & { view: number })[] = [];
    this.credit = Math.min(MAX_CREDIT, this.credit + seconds / SIM_DT);
    const apply = (input: InputMessage) => {
      // The dead neither move nor shoot.
      if (this.health > 0) {
        const result = stepFighter(this.fighter, restrict(input, phase), LEVEL, SIM_DT);
        this.fighter = result.fighter;
        this.using = input.use && !input.fire && Math.hypot(this.state.vx, this.state.vz) < 0.2 && this.state.grounded;
        if (result.shot) shots.push({ ...result.shot, view: input.view });
      }
      this.credit--;
    };
    if (!this.queue.length) {
      this.starved += seconds;
      // A silent client still falls, stops and releases the trigger.
      while (this.starved > STARVE_SECONDS && this.credit >= 1) {
        apply({ seq: 0, forward: 0, right: 0, yaw: this.yaw, pitch: this.pitch, view: 0, jump: false, crouch: this.state.crouched, fire: false, reload: false, ads: false, use: false });
      }
      return shots;
    }
    this.starved = 0;
    while (this.queue.length && this.credit >= 1) {
      const input = this.queue.shift()!;
      this.yaw = input.yaw;
      this.pitch = input.pitch;
      this.ack = input.seq;
      apply(input);
    }
    return shots;
  }
}
