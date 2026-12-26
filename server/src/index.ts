import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { PROTOCOL_VERSION, TICK_RATE } from "@game/shared";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT ?? 2567);

const server = new Server({ transport: new WebSocketTransport() });
await server.listen(PORT, HOST);

console.log(`server ready: ${HOST}:${PORT}, protocol ${PROTOCOL_VERSION}, tick ${TICK_RATE} Hz`);
