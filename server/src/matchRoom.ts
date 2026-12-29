import { Room, type Client } from "@colyseus/core";
import {
  LEVEL, MAX_PLAYERS, RIFLE, RULES, TICK_RATE, parseInput, sideOf, spawnPoint, trace,
  type Pong, type Pose, type Rules, type Shot, type ShotEvent, type Snapshot, type Team,
} from "@game/shared";
import { createMatch, type Member } from "./match.js";
import { PlayerSim } from "./playerSim.js";
import { rewind } from "./rewind.js";

/** Server-side settings. Never taken from join options, which clients control. */
export const config: Rules = { ...RULES };

const RECONNECT_SECONDS = 10;
const MAX_INVALID = 20;

interface Player {
  sim: PlayerSim; slot: number; connected: boolean; invalid: number; history: Pose[];
  team: Team; ready: boolean; number: number; kills: number; deaths: number;
}

export class MatchRoom extends Room {
  maxClients = MAX_PLAYERS;
  maxMessagesPerSecond = 200;
  private players = new Map<string, Player>();
  private started = performance.now();
  private last = performance.now();
  private intervals: number[] = [];
  private match = createMatch(config);
  private joined = 0;

  onCreate() {
    this.patchRate = null; // snapshots are sent explicitly, once per tick
    this.onMessage("input", (client, raw) => {
      const input = parseInput(raw);
      if (input) this.players.get(client.sessionId)?.sim.push(input);
      else this.reject(client);
    });
    this.onMessage("ready", (client, ready) => {
      const player = this.players.get(client.sessionId);
      if (typeof ready !== "boolean") return this.reject(client);
      if (player && this.match.state.phase === "lobby") player.ready = ready;
    });
    this.onMessage("team", (client, team) => {
      const player = this.players.get(client.sessionId);
      if (team !== "a" && team !== "b") return this.reject(client);
      // Teams are fixed once a match starts, and never exceed the team size.
      if (!player || this.match.state.phase !== "lobby" || player.team === team || this.teamCount(team) >= config.teamSize) return;
      player.team = team;
      player.ready = false;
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
    const team: Team = this.teamCount("a") <= this.teamCount("b") ? "a" : "b";
    const point = spawnPoint(sideOf(team, this.match.state.attackers), this.teamCount(team));
    const sim = new PlayerSim(point.x, point.z);
    // Joining a running match means watching until the next round.
    if (this.match.state.phase !== "lobby") sim.eliminate();
    this.players.set(client.sessionId, {
      sim, slot, team, ready: false, number: ++this.joined, kills: 0, deaths: 0, connected: true, invalid: 0, history: [],
    });
    console.log(`join ${client.sessionId} team ${team} (${this.players.size}/${MAX_PLAYERS})`);
  }

  private teamCount(team: Team) {
    return [...this.players.values()].filter((p) => p.team === team).length;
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
    const { state } = this.match;
    const fired: [string, (Shot & { view: number })[]][] = [];
    for (const [id, p] of this.players) {
      fired.push([id, p.sim.update(elapsed / 1000, state.phase)]);
      const { x, y, z, crouched } = p.sim.state;
      p.history.push({ time, x, y, z, yaw: p.sim.yaw, crouched });
      if (p.history.length > TICK_RATE) p.history.shift();
    }
    for (const [shooter, shots] of fired) for (const shot of shots) this.resolve(shooter, shot, time);

    const members: Member[] = [...this.players].map(([id, p]) => ({
      id, team: p.team, ready: p.ready, alive: p.sim.health > 0, connected: p.connected,
      x: p.sim.state.x, z: p.sim.state.z, using: p.sim.using,
    }));
    const before = state.phase;
    if (this.match.update(members, elapsed / 1000)) this.respawn(before === "lobby");

    const players = [...this.players].map(([id, p]) => ({
      id, slot: p.slot, yaw: p.sim.yaw, connected: p.connected, health: p.sim.health, team: p.team,
      ready: p.ready, number: p.number, kills: p.kills, deaths: p.deaths, ...p.sim.state,
    }));
    for (const client of this.clients) {
      const player = this.players.get(client.sessionId);
      if (player) client.send("snap", { time, ack: player.sim.ack, players, gun: player.sim.fighter.gun, match: state } satisfies Snapshot);
    }
  }

  /** Everyone back to their spawn, alive. A new match also clears the scoreboard. */
  private respawn(newMatch: boolean) {
    const index = { a: 0, b: 0 };
    for (const p of this.players.values()) {
      const point = spawnPoint(sideOf(p.team, this.match.state.attackers), index[p.team]++);
      p.sim.reset(point.x, point.z);
      p.history.length = 0;
      if (newMatch) p.kills = p.deaths = 0;
      if (this.match.state.phase === "lobby") p.ready = false;
    }
  }

  /** The server alone decides what a round hit, against where the shooter saw the others. */
  private resolve(shooter: string, shot: Shot & { view: number }, time: number) {
    const source = this.players.get(shooter);
    if (!source) return;
    // No friendly fire: rounds pass through team-mates.
    const targets = [...this.players]
      .filter(([, p]) => p.team !== source.team && p.sim.health > 0 && p.history.length)
      .map(([id, p]) => ({ id, ...rewind(p.history, shot.view, time)! }));
    const impact = trace(shot, LEVEL, targets);
    const victim = impact.target ? this.players.get(impact.target) : undefined;
    // Damage counts only while a round is being played; the lobby is a safe warm-up.
    const phase = this.match.state.phase;
    const live = phase === "live" || phase === "planted";
    const killed = live && !!victim && victim.sim.damage(RIFLE.damage[impact.surface as "body" | "head"]);
    if (killed) {
      victim!.deaths++;
      source.kills++;
    }
    this.broadcast("shot", { shooter, origin: shot.origin, killed, ...impact } satisfies ShotEvent);
  }
}
