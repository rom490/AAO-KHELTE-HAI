import { Room, type Client } from "@colyseus/core";
import { MAX_PLAYERS, TICK_RATE, parseInput, type Pong, type Snapshot } from "@game/shared";
import { PlayerSim } from "./playerSim.js";

const RECONNECT_SECONDS = 10;
const MAX_INVALID = 20;

interface Player { sim: PlayerSim; slot: number; connected: boolean; invalid: number }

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
    this.players.set(client.sessionId, { sim: new PlayerSim(-2.5 + slot, -8), slot, connected: true, invalid: 0 });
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

    for (const { sim } of this.players.values()) sim.update(elapsed / 1000);
    const players = [...this.players].map(([id, p]) =>
      ({ id, slot: p.slot, yaw: p.sim.yaw, connected: p.connected, ...p.sim.state }));
    for (const client of this.clients) {
      const player = this.players.get(client.sessionId);
      if (player) client.send("snap", { time: now - this.started, ack: player.sim.ack, players } satisfies Snapshot);
    }
  }
}
