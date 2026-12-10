import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Message } from "@blsc/contract";
import { Hub, type Connection } from "../src/hub.ts";
import { ConfigStore } from "../src/store.ts";

/** A pretend client connection that records everything sent to it. */
class FakeConnection implements Connection {
  received: Message[] = [];
  send(text: string): void {
    this.received.push(JSON.parse(text) as Message);
  }
  types(): string[] {
    return this.received.map((m) => m.type);
  }
}

const CORNERS = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.9, 0.9],
  [0.1, 0.9],
];
const DETECTIONS = {
  v: 0,
  type: "detections",
  t: 1,
  detector: "background",
  frame: [1280, 720],
  detections: [{ kind: "person", x: 0.5, y: 0.5, confidence: null }],
};

let hub: Hub;
let store: ConfigStore;
let logs: string[];

function connectAs(component: string): FakeConnection {
  const connection = new FakeConnection();
  hub.addClient(connection);
  hub.receive(connection, JSON.stringify({ v: 0, type: "hello", component }));
  connection.received = []; // ignore anything sent while joining
  return connection;
}

beforeEach(() => {
  store = new ConfigStore(join(mkdtempSync(join(tmpdir(), "hub-")), "config.json"));
  logs = [];
  hub = new Hub(
    store,
    () => 1000,
    (text) => logs.push(text),
  );
});

describe("relaying", () => {
  it("sends detections to the game only", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    const panel = connectAs("panel");

    hub.receive(vision, JSON.stringify(DETECTIONS));

    expect(game.types()).toEqual(["detections"]);
    expect(panel.types()).toEqual([]);
    expect(vision.types()).toEqual([]);
  });

  it("accepts detections from developer tools too (SPEC.md D-1)", () => {
    const bots = connectAs("tool");
    const game = connectAs("game");
    hub.receive(bots, JSON.stringify(DETECTIONS));
    expect(game.types()).toEqual(["detections"]);
  });

  it("sends panel commands to the right component", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    const panel = connectAs("panel");

    hub.receive(panel, JSON.stringify({ v: 0, type: "set_mode", mode: "constellation" }));
    hub.receive(panel, JSON.stringify({ v: 0, type: "set_detector", detector: "background" }));
    hub.receive(panel, JSON.stringify({ v: 0, type: "set_explain_view", enabled: true }));

    expect(game.types()).toEqual(["set_mode", "set_explain_view"]);
    expect(vision.types()).toEqual(["set_detector", "set_explain_view"]);
  });

  it("never sends explain frames to panels (no password check yet, SPEC.md P-6)", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    const panel = connectAs("panel");
    const frame = {
      v: 0,
      type: "explain_frame",
      t: 1,
      detector: "background",
      frame: [320, 180],
      format: "jpeg",
      image: "abc=",
    };

    hub.receive(vision, JSON.stringify(frame));

    expect(game.types()).toEqual(["explain_frame"]);
    expect(panel.types()).toEqual([]);
  });

  it("drops invalid messages without crashing, and logs why", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");

    hub.receive(vision, "not json");
    hub.receive(vision, JSON.stringify({ v: 0, type: "detections" }));

    expect(game.received).toEqual([]);
    expect(logs.filter((line) => line.startsWith("Dropped"))).toHaveLength(2);
  });

  it("drops connections messages sent by clients", () => {
    const panel = connectAs("panel");
    const other = connectAs("panel");
    panel.received = []; // the second panel joining sends a real update; ignore it
    hub.receive(other, JSON.stringify({ v: 0, type: "connections", t: 1, components: [] }));
    expect(panel.types()).toEqual([]);
  });
});

describe("calibration", () => {
  it("stores accepted corners and passes them to the game", () => {
    const panel = connectAs("panel");
    const game = connectAs("game");

    hub.receive(panel, JSON.stringify({ v: 0, type: "set_calibration", corners: CORNERS }));

    expect(store.get().calibration).toEqual(CORNERS);
    expect(game.received).toEqual([{ v: 0, type: "set_calibration", corners: CORNERS }]);
  });

  it("sends the stored calibration to a game when it connects", () => {
    store.setCalibration(CORNERS as never);
    const game = new FakeConnection();
    hub.addClient(game);
    hub.receive(game, JSON.stringify({ v: 0, type: "hello", component: "game" }));
    expect(game.received).toContainEqual({ v: 0, type: "set_calibration", corners: CORNERS });
  });
});

describe("connection status (SPEC.md S-4)", () => {
  it("tells panels who is connected, with their latest status", () => {
    const panel = connectAs("panel");
    const vision = connectAs("vision");
    hub.receive(
      vision,
      JSON.stringify({
        v: 0,
        type: "status",
        t: 1,
        component: "vision",
        ok: false,
        message: "No camera",
      }),
    );
    panel.received = [];

    hub.broadcastConnections();

    const [message] = panel.received;
    expect(message?.type).toBe("connections");
    if (message?.type !== "connections") return;
    expect(message.components.map((c) => c.component).sort()).toEqual(["panel", "vision"]);
    const visionEntry = message.components.find((c) => c.component === "vision");
    expect(visionEntry?.status).toMatchObject({ ok: false, message: "No camera" });
  });

  it("tells panels when a component disconnects", () => {
    const panel = connectAs("panel");
    const vision = connectAs("vision");
    hub.removeClient(vision);
    const last = panel.received.at(-1);
    expect(last?.type).toBe("connections");
    if (last?.type !== "connections") return;
    expect(last.components.map((c) => c.component)).toEqual(["panel"]);
  });
});
