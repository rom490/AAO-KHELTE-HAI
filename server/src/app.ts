import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, RULES, type Rules } from "@game/shared";
import { MatchRoom, config } from "./matchRoom.js";

export async function startServer(port: number, host: string, rules: Partial<Rules> = {}) {
  Object.assign(config, RULES, rules);
  const server = new Server({ transport: new WebSocketTransport({ maxPayload: 1024 }), greet: false });
  server.define(ROOM_NAME, MatchRoom);
  await server.listen(port, host);
  return server;
}
