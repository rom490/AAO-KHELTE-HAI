import { PROTOCOL_VERSION, TICK_RATE } from "@game/shared";
import { startServer } from "./app.js";

const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number(process.env.PORT ?? 2567);

await startServer(PORT, HOST);
console.log(`server ready: ${HOST}:${PORT}, protocol ${PROTOCOL_VERSION}, tick ${TICK_RATE} Hz`);
