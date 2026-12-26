import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME } from "@game/shared";
import { TestRoom } from "./testRoom.js";

export async function startServer(port: number, host: string) {
  const server = new Server({ transport: new WebSocketTransport({ maxPayload: 1024 }), greet: false });
  server.define(ROOM_NAME, TestRoom);
  await server.listen(port, host);
  return server;
}
