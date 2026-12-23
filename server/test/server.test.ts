/**
 * End to end: a real server on a free port, with real clients connected
 * through @blsc/client, the same way the game, panel and tools connect.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { connect, type Client } from "@blsc/client";
import WebSocket from "ws";
import type { Message } from "@blsc/contract";
import { readConfig } from "../src/config.ts";
import { startServer, type RunningServer } from "../src/server.ts";

const until = async (check: () => boolean, timeoutMs = 3000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

let server: RunningServer | undefined;
const clients: Client[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) client.close();
  await server?.close();
});

describe("server", () => {
  it("relays detections from a source to the game over WebSockets", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "server-"));
    server = await startServer({ ...readConfig({ DATA_DIR: dataDir }), port: 0 });
    const url = `ws://127.0.0.1:${server.port}/ws`;

    const gameReceived: Message[] = [];
    const game = connect({ url, component: "game", onMessage: (m) => gameReceived.push(m) });
    const source = connect({ url, component: "tool", name: "test-source" });
    clients.push(game, source);
    await until(() => game.connected && source.connected);
    // Give the server a moment to process both hellos.
    await new Promise((resolve) => setTimeout(resolve, 50));

    source.send({
      v: 0,
      type: "detections",
      t: Date.now() / 1000,
      detector: "simulated",
      frame: [1280, 720],
      detections: [{ kind: "person", x: 0.25, y: 0.75, confidence: null }],
    });

    await until(() => gameReceived.some((m) => m.type === "detections"));
    const detections = gameReceived.find((m) => m.type === "detections");
    expect(detections).toMatchObject({ detections: [{ x: 0.25, y: 0.75 }] });
  });

  it("keeps camera pictures from other websites, and reports the game page", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "server-"));
    server = await startServer({ ...readConfig({ DATA_DIR: dataDir }), port: 0 });
    const { port } = server;
    const health = async () => (await fetch(`http://127.0.0.1:${port}/health`)).json();

    /** A raw socket, so the test can choose the Origin header a browser would send. */
    async function joinAs(component: string, origin?: string) {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin });
      const types: string[] = [];
      socket.on("message", (data) => types.push((JSON.parse(String(data)) as Message).type));
      await new Promise((resolve) => socket.on("open", resolve));
      socket.send(JSON.stringify({ v: 0, type: "hello", component }));
      await until(() => types.includes("settings"));
      sockets.push(socket);
      return { socket, types };
    }
    const sockets: WebSocket[] = [];

    const vision = await joinAs("vision");
    const stranger = await joinAs("game", "http://other.example");
    expect(await health()).toEqual({ game: false });

    const game = await joinAs("game", `http://127.0.0.1:${port}`);
    expect(await health()).toEqual({ game: true });

    vision.socket.send(
      JSON.stringify({
        v: 0,
        type: "explain_frame",
        t: 1,
        detector: "background",
        frame: [320, 180],
        format: "jpeg",
        image: "abc=",
      }),
    );
    await until(() => game.types.includes("explain_frame"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(stranger.types).not.toContain("explain_frame");
    for (const socket of sockets) socket.close();
  });

  it("explains how to build the pages when they are missing", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "server-"));
    const config = {
      ...readConfig({ DATA_DIR: dataDir }),
      port: 0,
      gameDir: join(dataDir, "nope"),
    };
    server = await startServer(config);
    const response = await fetch(`http://127.0.0.1:${server.port}/`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("pnpm build");
  });
});
