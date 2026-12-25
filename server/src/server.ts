/**
 * Starts the HTTP server (pages, SPEC.md S-1) and the WebSocket endpoint at
 * /ws (messages, SPEC.md C-1) on one port. GET /health says whether the game
 * page is connected, for the supervisor (SPEC.md R-2). GET /starting is the page
 * the kiosk opens first.
 */
import { existsSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import sirv from "sirv";
import { WebSocketServer } from "ws";
import type { ServerConfig } from "./config.ts";
import { Hub, type HubOptions } from "./hub.ts";
import { isOnThisComputer } from "./local.ts";
import { panelAddresses, startingPage } from "./starting.ts";
import { ConfigStore } from "./store.ts";

/** How often panels get a fresh connection list (SPEC.md S-4). */
const CONNECTIONS_EVERY_MS = 2000;

export interface RunningServer {
  port: number;
  hub: Hub;
  close(): Promise<void>;
}

export function startServer(
  config: ServerConfig,
  options: Pick<HubOptions, "closeExhibit"> = {},
): Promise<RunningServer> {
  const store = new ConfigStore(join(config.dataDir, "config.json"));
  const hub = new Hub(store, { ...options, password: config.panelPassword });
  if (!config.panelPassword) {
    console.log("No PANEL_PASSWORD set: the operator panel can't log in to see camera images.");
  }

  const servePanel = staticFiles(config.panelDir, "operator panel");
  const serveGame = staticFiles(config.gameDir, "game");
  const http = createServer((request, response) => {
    if (request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({ game: hub.hasLocalGame() }));
    } else if (request.url === "/starting") {
      const addresses = panelAddresses(config.host, config.port);
      response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
      response.end(startingPage(addresses, config.version));
    } else if (request.url?.startsWith("/panel")) {
      request.url = request.url.slice("/panel".length) || "/";
      servePanel(request, response);
    } else {
      serveGame(request, response);
    }
  });

  const sockets = new WebSocketServer({ server: http, path: "/ws" });
  sockets.on("connection", (socket, request) => {
    hub.addClient(socket, { onThisComputer: isOnThisComputer(request, config.host) });
    socket.on("message", (data) => hub.receive(socket, String(data)));
    socket.on("close", () => hub.removeClient(socket));
    socket.on("error", (error) => console.error("WebSocket error:", error.message));
  });

  const timer = setInterval(() => hub.broadcastConnections(), CONNECTIONS_EVERY_MS);

  return new Promise((resolve) => {
    http.listen(config.port, config.host, () => {
      const address = http.address();
      const port = typeof address === "object" && address ? address.port : config.port;
      resolve({
        port,
        hub,
        close: () =>
          new Promise((done) => {
            clearInterval(timer);
            for (const socket of sockets.clients) socket.terminate();
            sockets.close();
            http.close(() => done());
          }),
      });
    });
  });
}

/** Serve a built page folder, or explain how to build it if it is missing. */
function staticFiles(dir: string, label: string) {
  if (!existsSync(dir)) {
    return (_request: IncomingMessage, response: ServerResponse) => {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end(`The ${label} has not been built. Run "pnpm build", or use "pnpm dev".`);
    };
  }
  return sirv(dir, { single: true });
}
