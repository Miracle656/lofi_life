import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import type { Server } from "node:http";
import { Hub } from "./server/live";
import { relay } from "./server/socket";

/**
 * Serves the gas sponsor at /api/sponsor during local development, using the same handler
 * that runs as a serverless function in production. The sponsor key is read from
 * .env.local on the server side only; it has no VITE_ prefix, so it is never bundled.
 */
function sponsorApi(env: Record<string, string>): Plugin {
  return {
    name: "yeti-life-sponsor-api",
    configureServer(server) {
      server.middlewares.use("/api/sponsor", async (req, res) => {
        try {
          const { handleSponsor } = await server.ssrLoadModule("/server/sponsor.ts");
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const request = new Request("http://localhost/api/sponsor", {
            method: req.method,
            body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
          });
          const response: Response = await handleSponsor(
            request,
            env,
            req.socket.remoteAddress ?? "local",
          );
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          server.ssrFixStacktrace(error as Error);
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: "Sponsor failed" }));
          console.error(error);
        }
      });
    },
  };
}

/**
 * Serves what the yetis remember at /api/memory during local development, with the same
 * handler that runs as a serverless function in production. The key that signs for the game
 * at Walrus Memory is read from .env.local on the server side only, like the sponsor's.
 */
function memoryApi(env: Record<string, string>): Plugin {
  return {
    name: "yeti-life-memory-api",
    configureServer(server) {
      server.middlewares.use("/api/memory", async (req, res) => {
        try {
          const { handleMemory } = await server.ssrLoadModule("/server/memory.ts");
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const request = new Request("http://localhost/api/memory", {
            method: req.method,
            body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
          });
          const response: Response = await handleMemory(request, env, req.socket.remoteAddress ?? "local");
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          server.ssrFixStacktrace(error as Error);
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: "Memory failed" }));
          console.error(error);
        }
      });
    },
  };
}

/**
 * Runs the live relay on the dev server itself, at /live, so that players on this machine (or
 * any that can reach it) see each other with nothing else to start. It shares the server
 * with the dev server's own reloading, which answers on a different path.
 */
function liveRelay(): Plugin {
  return {
    name: "yeti-life-live-relay",
    configureServer(server) {
      const http = server.httpServer as Server | null;
      if (!http) return;
      const hub = new Hub();
      const beat = setInterval(() => hub.tick(), 200);
      http.on("upgrade", relay(hub));
      http.on("close", () => clearInterval(beat));
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), tailwindcss(), sponsorApi(env), memoryApi(env), liveRelay()],
  };
});
