import { Client, type Room } from "@colyseus/sdk";
import {
  LEVEL, MAX_PLAYERS, ROOM_NAME, delayQueue, interpolate, spawn, step,
  type InputMessage, type MoveInput, type Pong, type Pose, type Snapshot,
} from "@game/shared";

const RETRY_MS = 3000;
const MAX_PENDING = 240;

export interface Options { url: string | null; lag: number; jitter: number; interpolation: number }

/**
 * Local player state plus the optional server link. Without a server it is plain
 * single-player. With one, inputs are predicted locally and corrected by snapshots.
 */
export function createSession(options: Options) {
  let room: Room | null = null;
  let online = false;
  let status = options.url ? "connecting" : "offline";
  let state = spawn();
  let previous = state;
  let seq = 0;
  let ping = 0;
  let pong: Pong | null = null;
  let clock: number | null = null; // server time minus local time
  let pending: InputMessage[] = [];
  const offset = { x: 0, y: 0, z: 0 }; // hides small corrections from the camera
  const remotes = new Map<string, { slot: number; connected: boolean; poses: Pose[] }>();
  const up = delayQueue(options.lag, options.jitter);
  const down = delayQueue(options.lag, options.jitter);

  const send = (type: string, message: unknown) => {
    const target = room;
    up.push(performance.now(), () => { if (online && room === target) target?.send(type, message); });
  };

  function receive(snap: Snapshot) {
    const now = performance.now();
    const sample = snap.time - now;
    clock = clock === null || sample > clock ? sample : clock + (sample - clock) * 0.02;

    const seen = new Set<string>();
    for (const player of snap.players) {
      if (player.id === room!.sessionId) {
        const before = state;
        pending = pending.filter((i) => i.seq > snap.ack);
        const { id, slot, yaw, connected, ...server } = player;
        state = pending.reduce((s, i) => step(s, i, LEVEL), server);
        const dx = before.x - state.x, dy = before.y - state.y, dz = before.z - state.z;
        const large = Math.hypot(dx, dy, dz) > 1.5;
        offset.x = large ? 0 : offset.x + dx;
        offset.y = large ? 0 : offset.y + dy;
        offset.z = large ? 0 : offset.z + dz;
        previous = large ? state : { ...previous, x: previous.x - dx, y: previous.y - dy, z: previous.z - dz };
        continue;
      }
      seen.add(player.id);
      const remote = remotes.get(player.id) ?? { slot: player.slot, connected: true, poses: [] };
      remote.connected = player.connected;
      remote.poses.push({ time: snap.time, x: player.x, y: player.y, z: player.z, yaw: player.yaw, crouched: player.crouched });
      if (remote.poses.length > 60) remote.poses.shift();
      remotes.set(player.id, remote);
    }
    for (const id of remotes.keys()) if (!seen.has(id)) remotes.delete(id);
  }

  function reset() {
    pending = [];
    clock = null;
    up.clear();
    down.clear();
    remotes.forEach((r) => (r.poses.length = 0));
  }

  async function connect(client: Client) {
    try {
      const joined = await client.joinOrCreate(ROOM_NAME);
      room = joined;
      reset();
      seq = 0;
      online = true;
      status = "online";
      joined.reconnection.minUptime = 0;
      const later = <T>(handle: (message: T) => void) => (message: T) =>
        down.push(performance.now(), () => { if (room === joined) handle(message); });
      joined.onMessage("snap", later(receive));
      joined.onMessage("pong", later((m: Pong) => { pong = m; ping = performance.now() - m.t; }));
      joined.onDrop(() => { online = false; status = "reconnecting"; reset(); });
      joined.onReconnect(() => { online = true; status = "online"; reset(); });
      joined.onError((code, message) => console.warn("room error", code, message));
      joined.onLeave((code) => {
        online = false;
        room = null;
        remotes.clear();
        status = `disconnected (${code}), retrying`;
        setTimeout(() => void connect(client), RETRY_MS);
      });
    } catch (error) {
      console.warn("Could not join the server:", (error as Error).message);
      status = "server unreachable, retrying";
      setTimeout(() => void connect(client), RETRY_MS);
    }
  }

  if (options.url) {
    void connect(new Client(options.url));
    setInterval(() => { if (online) send("ping", performance.now()); }, 1000);
  }

  return {
    online: () => online,
    /** One fixed simulation step: predict locally, and tell the server the input only. */
    step(input: MoveInput) {
      previous = state;
      if (online) {
        const message = { ...input, seq: ++seq };
        pending.push(message);
        if (pending.length > MAX_PENDING) pending.shift();
        send("input", message);
      }
      // While reconnecting, hold still instead of predicting moves the server never sees.
      if (online || status === "offline" || !room) state = step(state, input, LEVEL);
    },
    update(seconds: number) {
      const now = performance.now();
      up.flush(now);
      down.flush(now);
      const keep = Math.exp(-12 * seconds);
      offset.x *= keep; offset.y *= keep; offset.z *= keep;
    },
    /** Skip render interpolation after a pause. */
    hold: () => (previous = state),
    state: () => state,
    /** Previous and current state with the correction offset applied, for the camera. */
    view() {
      const shift = (s: typeof state) => ({ ...s, x: s.x + offset.x, y: s.y + offset.y, z: s.z + offset.z });
      return [shift(previous), shift(state)] as const;
    },
    remotes() {
      const time = clock === null ? 0 : performance.now() + clock - options.interpolation;
      return [...remotes].map(([id, r]) => ({ id, slot: r.slot, connected: r.connected, pose: interpolate(r.poses, time) }));
    },
    describe() {
      if (!options.url) return "offline (no server configured)";
      if (!online) return status;
      return `online ${remotes.size + 1}/${MAX_PLAYERS} | id ${room!.sessionId}\n` +
        `ping ${ping.toFixed(0)} ms | server ${pong?.tickHz.toFixed(1) ?? "?"} Hz (p95 ${pong?.tickP95.toFixed(0) ?? "?"} ms)`;
    },
    /** Test hook: cut the socket as a network failure would. */
    drop: () => (room?.connection.transport as unknown as { ws?: WebSocket } | undefined)?.ws?.close(),
  };
}

/** `?server=URL|off&lag=ms&jitter=ms&interp=ms`. Local pages use the local server by default. */
export function sessionOptions(): Options {
  const query = new URLSearchParams(location.search);
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const server = query.get("server") ?? (local ? "http://127.0.0.1:2567" : "off");
  const number = (name: string, fallback: number) => {
    const value = Number(query.get(name) ?? fallback);
    return Number.isFinite(value) ? Math.min(2000, Math.max(0, value)) : fallback;
  };
  return { url: server === "off" ? null : server, lag: number("lag", 0), jitter: number("jitter", 0), interpolation: number("interp", 100) };
}
