/**
 * Runs the live relay on its own, for when the game is served from somewhere that cannot keep
 * a connection open (a static host, or serverless functions).
 *
 *   pnpm live              listens on port 8787
 *   PORT=9000 pnpm live
 *
 * Point the game at it by setting VITE_LIVE_URL, for example wss://relay.example.com/live.
 * In development there is no need: the dev server runs the relay itself.
 */
import { createServer } from "node:http";
import { Hub, LIVE_PATH } from "./live";
import { relay } from "./socket";

const port = Number(process.env.PORT ?? 8787);
const hub = new Hub();
setInterval(() => hub.tick(), 200);

const server = createServer((_, response) => {
  response.writeHead(200, { "content-type": "text/plain" });
  response.end(`Yeti Life live relay: ${hub.size} connected\n`);
});
server.on("upgrade", relay(hub));
server.listen(port, () => console.log(`Live relay listening on port ${port}, path ${LIVE_PATH}`));
