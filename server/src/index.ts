import { PROTOCOL_VERSION, TICK_RATE } from "@game/shared";
import { startServer } from "./app.js";

const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number(process.env.PORT ?? 2567);

// e.g. MIN_PER_TEAM=2 ROUNDS_TO_WIN=3 for shorter or stricter test matches
const rules: Record<string, number> = {};
for (const [env, key] of [["MIN_PER_TEAM", "minPerTeam"], ["ROUNDS_TO_WIN", "roundsToWin"], ["ROUND_SECONDS", "roundSeconds"]] as const) {
  const value = Number(process.env[env]);
  if (Number.isInteger(value) && value > 0) rules[key] = value;
}
await startServer(PORT, HOST, rules);
console.log(`server ready: ${HOST}:${PORT}, protocol ${PROTOCOL_VERSION}, tick ${TICK_RATE} Hz`);
