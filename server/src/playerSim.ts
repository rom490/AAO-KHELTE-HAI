import { LEVEL, SIM_DT, spawn, step, type InputMessage, type MoveState } from "@game/shared";

const MAX_QUEUE = 30;
const MAX_CREDIT = 12; // largest burst accepted after network jitter, in steps
const STARVE_SECONDS = 0.5;

/**
 * Authoritative movement for one player. Inputs are applied no faster than real time,
 * so sending more of them does not move a player faster.
 */
export class PlayerSim {
  state: MoveState;
  yaw = 0;
  ack = 0;
  private lastSeq = 0;
  private queue: InputMessage[] = [];
  private credit = 0;
  private starved = 0;

  constructor(x: number, z: number) {
    this.state = spawn(x, z);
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

  update(seconds: number) {
    this.credit = Math.min(MAX_CREDIT, this.credit + seconds / SIM_DT);
    if (!this.queue.length) {
      this.starved += seconds;
      // A silent client still falls and stops; it does not hang in mid-air.
      while (this.starved > STARVE_SECONDS && this.credit >= 1) {
        this.state = step(this.state, { forward: 0, right: 0, yaw: this.yaw, jump: false, crouch: this.state.crouched }, LEVEL);
        this.credit--;
      }
      return;
    }
    this.starved = 0;
    while (this.queue.length && this.credit >= 1) {
      const input = this.queue.shift()!;
      this.state = step(this.state, input, LEVEL);
      this.yaw = input.yaw;
      this.ack = input.seq;
      this.credit--;
    }
  }
}
