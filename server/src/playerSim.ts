import {
  LEVEL, MAX_HEALTH, SIM_DT, newGun, spawn, stepFighter,
  type Fighter, type InputMessage, type Shot,
} from "@game/shared";

const MAX_QUEUE = 30;
const MAX_CREDIT = 12; // largest burst accepted after network jitter, in steps
const STARVE_SECONDS = 0.5;
const RESPAWN_SECONDS = 3;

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
  private dead = 0;

  constructor(private readonly x: number, private readonly z: number) {
    this.fighter = { move: spawn(x, z), gun: newGun() };
  }

  get state() {
    return this.fighter.move;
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
    if (this.health === 0) this.dead = RESPAWN_SECONDS;
    return this.health === 0;
  }

  /** Applies queued inputs and returns the rounds fired, for the room to resolve. */
  update(seconds: number) {
    const shots: (Shot & { view: number })[] = [];
    this.credit = Math.min(MAX_CREDIT, this.credit + seconds / SIM_DT);
    if (this.health <= 0 && (this.dead -= seconds) <= 0) {
      this.health = MAX_HEALTH;
      this.fighter = { move: spawn(this.x, this.z), gun: newGun() };
    }
    const apply = (input: InputMessage) => {
      // The dead neither move nor shoot.
      if (this.health > 0) {
        const result = stepFighter(this.fighter, input, LEVEL, SIM_DT);
        this.fighter = result.fighter;
        if (result.shot) shots.push({ ...result.shot, view: input.view });
      }
      this.credit--;
    };
    if (!this.queue.length) {
      this.starved += seconds;
      // A silent client still falls, stops and releases the trigger.
      while (this.starved > STARVE_SECONDS && this.credit >= 1) {
        apply({ seq: 0, forward: 0, right: 0, yaw: this.yaw, pitch: this.pitch, view: 0, jump: false, crouch: this.state.crouched, fire: false, reload: false, ads: false });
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
