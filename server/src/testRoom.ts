import { Room, type Client } from "@colyseus/core";
import {
  LEVEL, MAX_PLAYERS, RIFLE, TICK_RATE, parseInput, trace,
  type Pong, type Pose, type Shot, type ShotEvent, type Snapshot,
} from "@game/shared";
import { rewind } from "./rewind.js";
import { PlayerSim } from "./playerSim.js";

const RECONNECT_SECONDS = 10;
const MAX_INVALID = 20;

interface Player { sim: PlayerSim; slot: number; connected: boolean; invalid: number; history: Pose[] }

export class TestRoom extends Room {
  maxClients = MAX_PLAYERS;
  maxMessagesPerSecond = 200;
  private players = new Map<string, Player>();
  private started = performance.now();
  private last = performance.now();
  private intervals: number[] = [];

  onCreate() {
    this.patchRate = null; // snapshots are sent explicitly, once per tick
    this.onMessage("input", (client, raw) => {
      const input = parseInput(raw);
      if (input) this.players.get(client.sessionId)?.sim.push(input);
      else this.reject(client);
    });
    this.onMessage("ping", (client, t) => {
      if (typeof t !== "number" || !Number.isFinite(t)) return this.reject(client);
      client.send("pong", { t, ...this.tickStats() } satisfies Pong);
    });
    this.onMessage("*", (client) => this.reject(client));
    this.setSimulationInterval(() => this.tick(), 1000 / TICK_RATE);
  }

  onJoin(client: Client) {
    const used = new Set([...this.players.values()].map((p) => p.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    this.players.set(client.sessionId, { sim: new PlayerSim(-2.5 + slot, -8), slot, connected: true, invalid: 0, history: [] });
    console.log(`join ${client.sessionId} slot ${slot} (${this.players.size}/${MAX_PLAYERS})`);
  }

  onDrop(client: Client) {
    const player = this.players.get(client.sessionId);
    if (!player || player.invalid >= MAX_INVALID) return; // kicked players get no held slot
    player.connected = false;
    player.sim.clear();
    console.log(`drop ${client.sessionId}, holding slot ${RECONNECT_SECONDS}s`);
    this.allowReconnection(client, RECONNECT_SECONDS).catch(() => {});
  }

  onReconnect(client: Client) {
    const player = this.players.get(client.sessionId);
    if (player) player.connected = true;
    console.log(`reconnect ${client.sessionId}`);
  }

  onLeave(client: Client) {
    if (this.players.delete(client.sessionId)) console.log(`leave ${client.sessionId}`);
  }

  private reject(client: Client) {
    const player = this.players.get(client.sessionId);
    if (player && ++player.invalid === MAX_INVALID) {
      console.warn(`kick ${client.sessionId}: invalid packets`);
      client.leave(4002);
    }
  }

  private tickStats() {
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const mean = sorted.reduce((a, b) => a + b, 0) / (sorted.length || 1);
    return { tickHz: mean ? 1000 / mean : 0, tickP95: sorted[Math.floor(sorted.length * 0.95)] ?? 0 };
  }

  private tick() {
    const now = performance.now();
    const elapsed = Math.min(now - this.last, 250);
    this.last = now;
    this.intervals.push(elapsed);
    if (this.intervals.length > 300) this.intervals.shift();

    const time = now - this.started;
    const fired: [string, (Shot & { view: number })[]][] = [];
    for (const [id, p] of this.players) {
      fired.push([id, p.sim.update(elapsed / 1000)]);
      const { x, y, z, crouched } = p.sim.state;
      p.history.push({ time, x, y, z, yaw: p.sim.yaw, crouched });
      if (p.history.length > TICK_RATE) p.history.shift();
    }
    for (const [shooter, shots] of fired) for (const shot of shots) this.resolve(shooter, shot, time);

    const players = [...this.players].map(([id, p]) =>
      ({ id, slot: p.slot, yaw: p.sim.yaw, connected: p.connected, health: p.sim.health, ...p.sim.state }));
    for (const client of this.clients) {
      const player = this.players.get(client.sessionId);
      if (player) client.send("snap", { time, ack: player.sim.ack, players, gun: player.sim.fighter.gun } satisfies Snapshot);
    }
  }

  /** The server alone decides what a round hit, against where the shooter saw the others. */
  private resolve(shooter: string, shot: Shot & { view: number }, time: number) {
    const targets = [...this.players]
      .filter(([id, p]) => id !== shooter && p.sim.health > 0)
      .map(([id, p]) => ({ id, ...rewind(p.history, shot.view, time)! }));
    const impact = trace(shot, LEVEL, targets);
    const victim = impact.target ? this.players.get(impact.target) : undefined;
    const killed = !!victim && victim.sim.damage(RIFLE.damage[impact.surface as "body" | "head"]);
    this.broadcast("shot", { shooter, origin: shot.origin, killed, ...impact } satisfies ShotEvent);
  }
}
