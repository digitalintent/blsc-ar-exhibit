import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer, type WebSocket as ServerSocket } from "ws";
import type { Message } from "@blsc/contract";
import { browserServerUrl, connect, type Client } from "../src/index.ts";

describe("browserServerUrl", () => {
  it("uses the page's host, at /ws", () => {
    expect(browserServerUrl({ protocol: "http:", host: "192.168.1.20:8080" })).toBe(
      "ws://192.168.1.20:8080/ws",
    );
    expect(browserServerUrl({ protocol: "https:", host: "example.local" })).toBe(
      "wss://example.local/ws",
    );
  });
});

/** A throwaway WebSocket server on a free port that records what it receives. */
function startServer(port = 0) {
  const server = new WebSocketServer({ port, host: "127.0.0.1" });
  const received: Message[] = [];
  const sockets: ServerSocket[] = [];
  server.on("connection", (socket) => {
    sockets.push(socket);
    socket.on("message", (data) => received.push(JSON.parse(String(data)) as Message));
  });
  const ready = new Promise<number>((resolve) =>
    server.on("listening", () => resolve((server.address() as AddressInfo).port)),
  );
  const stop = () =>
    new Promise<void>((resolve) => {
      for (const socket of sockets) socket.terminate();
      server.close(() => resolve());
    });
  return { server, received, sockets, ready, stop };
}

const until = async (check: () => boolean, timeoutMs = 3000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

let client: Client | undefined;
let stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  client?.close();
  await Promise.all(stops.map((stop) => stop()));
  stops = [];
});

describe("connect", () => {
  it("sends hello, then status heartbeats", async () => {
    const srv = startServer();
    stops.push(srv.stop);
    const port = await srv.ready;

    client = connect({
      url: `ws://127.0.0.1:${port}`,
      component: "tool",
      name: "test",
      heartbeatMs: 20,
      getStatus: () => ({ ok: true, message: "fine" }),
    });

    await until(() => srv.received.filter((m) => m.type === "status").length >= 2);
    expect(srv.received[0]).toEqual({ v: 0, type: "hello", component: "tool", name: "test" });
    expect(srv.received[1]).toMatchObject({ type: "status", component: "tool", message: "fine" });
  });

  it("sends a status at once when asked, without waiting for the heartbeat", async () => {
    const srv = startServer();
    stops.push(srv.stop);
    const port = await srv.ready;
    client = connect({ url: `ws://127.0.0.1:${port}`, component: "tool", heartbeatMs: 60_000 });
    const statuses = () => srv.received.filter((m) => m.type === "status").length;
    await until(() => statuses() === 1);
    client.sendStatus();
    await until(() => statuses() === 2);
  });

  it("passes valid messages on and drops invalid ones", async () => {
    const srv = startServer();
    stops.push(srv.stop);
    const port = await srv.ready;
    const got: Message[] = [];
    client = connect({
      url: `ws://127.0.0.1:${port}`,
      component: "game",
      onMessage: (m) => got.push(m),
    });

    await until(() => srv.sockets.length === 1);
    srv.sockets[0]!.send("not json");
    srv.sockets[0]!.send(JSON.stringify({ v: 0, type: "set_mode" })); // missing mode
    srv.sockets[0]!.send(JSON.stringify({ v: 0, type: "set_mode", mode: "constellation" }));

    await until(() => got.length === 1);
    expect(got[0]).toEqual({ v: 0, type: "set_mode", mode: "constellation" });
  });

  it("reconnects after the server goes away and comes back", async () => {
    const first = startServer();
    const port = await first.ready;
    const changes: boolean[] = [];
    client = connect({
      url: `ws://127.0.0.1:${port}`,
      component: "game",
      onConnectionChange: (c) => changes.push(c),
    });
    await until(() => client!.connected);

    await first.stop();
    await until(() => !client!.connected);

    const second = startServer(port);
    stops.push(second.stop);
    await second.ready;
    await until(() => client!.connected, 5000);
    expect(changes).toEqual([true, false, true]);
    // Connected on our side doesn't mean the server has read our hello yet.
    await until(() => second.received.length > 0);
    expect(second.received[0]).toMatchObject({ type: "hello", component: "game" });
  });

  it("send returns false while disconnected", () => {
    client = connect({ url: "ws://127.0.0.1:1", component: "game" });
    expect(client.send({ v: 0, type: "reset_mode" })).toBe(false);
  });
});
