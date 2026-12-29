import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Message } from "@blsc/contract";
import { GAME_SILENT_AFTER_SECONDS, Hub, type Connection } from "../src/hub.ts";
import { ROUTES } from "../src/routes.ts";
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

const PASSWORD = "staff only";
const EXPLAIN_FRAME = {
  v: 0,
  type: "explain_frame",
  t: 1,
  detector: "background",
  frame: [320, 180],
  format: "jpeg",
  image: "abc=",
};

let hub: Hub;
let store: ConfigStore;
let logs: string[];
let dataDir: string;

function connectAs(component: string, { onThisComputer = true } = {}): FakeConnection {
  const connection = new FakeConnection();
  hub.addClient(connection, { onThisComputer });
  hub.receive(connection, JSON.stringify({ v: 0, type: "hello", component }));
  connection.received = []; // ignore anything sent while joining
  return connection;
}

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "hub-"));
  store = new ConfigStore(join(dataDir, "config.json"));
  logs = [];
  hub = new Hub(store, {
    password: PASSWORD,
    now: () => 1000,
    log: (text) => logs.push(text),
  });
});

/** A panel that has logged in with the right password. */
function loggedInPanel(): FakeConnection {
  const panel = connectAs("panel");
  hub.receive(panel, JSON.stringify({ v: 0, type: "auth", password: PASSWORD }));
  panel.received = [];
  return panel;
}

describe("when the settings can't be written to disk", () => {
  it("keeps running with the change, and tells staff", () => {
    const panel = loggedInPanel();
    const vision = connectAs("vision");
    // A folder where the file should be: nothing can replace or write it.
    mkdirSync(join(dataDir, "config.json"));
    const settings = { explain_rate: 10 };
    hub.receive(panel, JSON.stringify({ v: 0, type: "update_settings", settings }));
    expect(panel.received).toContainEqual(
      expect.objectContaining({ type: "error", message: expect.stringContaining("disk") }),
    );
    expect(vision.received).toContainEqual(
      expect.objectContaining({
        type: "settings",
        settings: expect.objectContaining({ explain_rate: 10 }),
      }),
    );
  });
});

describe("closing the exhibit (SPEC.md P-12)", () => {
  const CLOSE = JSON.stringify({ v: 0, type: "close_exhibit" });
  let closed: number;
  beforeEach(() => {
    closed = 0;
    hub = new Hub(store, {
      password: PASSWORD,
      log: (text) => logs.push(text),
      closeExhibit: () => closed++,
    });
  });

  it("asks the supervisor, and logs it", () => {
    const panel = loggedInPanel();
    hub.receive(panel, CLOSE);
    expect(closed).toBe(1);
    expect(panel.types()).toEqual([]);
    expect(logs).toContain("panel sent close_exhibit {}");
  });

  it("refuses anything that isn't a panel", () => {
    const game = connectAs("game");
    hub.receive(game, CLOSE);
    expect(closed).toBe(0);
    expect(game.received).toMatchObject([{ type: "error", rejected_type: "close_exhibit" }]);
  });

  it("says so when there is no supervisor to ask", () => {
    hub = new Hub(store, { password: PASSWORD, log: (text) => logs.push(text) });
    const panel = loggedInPanel();
    hub.receive(panel, CLOSE);
    expect(panel.received).toMatchObject([{ type: "error", rejected_type: "close_exhibit" }]);
  });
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
    const panel = loggedInPanel();

    hub.receive(panel, JSON.stringify({ v: 0, type: "set_mode", mode: "constellation" }));
    hub.receive(panel, JSON.stringify({ v: 0, type: "set_detector", detector: "background" }));
    hub.receive(panel, JSON.stringify({ v: 0, type: "set_explain_view", enabled: true }));

    expect(game.types()).toEqual(["set_mode", "set_explain_view"]);
    expect(vision.types()).toEqual(["set_detector", "set_explain_view"]);
  });

  it("sends no explain frames to a game page that isn't on this computer (SPEC.md P-6)", () => {
    const vision = connectAs("vision");
    const elsewhere = connectAs("game", { onThisComputer: false });

    hub.receive(vision, JSON.stringify(EXPLAIN_FRAME));
    hub.receive(vision, JSON.stringify(DETECTIONS));

    expect(elsewhere.types()).toEqual(["detections"]);
    expect(logs).toContain(
      "game is from another computer or website, so it gets no camera pictures",
    );
  });

  it("sends the game its pictures, and previewing panels theirs (SPEC.md P-6, P-14)", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    const stranger = connectAs("panel");
    const staff = loggedInPanel();
    const notLooking = loggedInPanel();
    hub.receive(staff, JSON.stringify({ v: 0, type: "set_preview", enabled: true }));
    game.received = [];
    staff.received = [];
    notLooking.received = [];
    stranger.received = []; // the second panel joining sends a connections update

    hub.receive(vision, JSON.stringify(EXPLAIN_FRAME));
    hub.receive(vision, JSON.stringify({ ...EXPLAIN_FRAME, type: "preview_frame" }));

    // The preview is always the real picture, so the wall must never get it.
    expect(game.types()).toEqual(["explain_frame"]);
    expect(staff.types()).toEqual(["preview_frame"]);
    expect(stranger.types()).toEqual([]);
    expect(notLooking.types()).toEqual([]);
  });

  it("drops invalid messages without crashing, logs why and tells the sender", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");

    hub.receive(vision, "not json");
    hub.receive(vision, JSON.stringify({ v: 0, type: "detections" }));

    expect(game.received).toEqual([]);
    expect(logs.filter((line) => line.startsWith("Dropped"))).toHaveLength(2);
    expect(vision.types()).toEqual(["error", "error"]);
  });

  it("drops server-only messages sent by clients", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    hub.receive(vision, JSON.stringify({ v: 0, type: "settings", settings: DEFAULT_SETTINGS }));
    hub.receive(vision, JSON.stringify({ v: 0, type: "auth_result", ok: true }));
    hub.receive(vision, JSON.stringify({ v: 0, type: "error", message: "x" }));
    expect(game.received).toEqual([]);
  });

  it("drops connections messages sent by clients", () => {
    const panel = loggedInPanel();
    const other = loggedInPanel();
    panel.received = []; // the second panel joining sends a real update; ignore it
    hub.receive(other, JSON.stringify({ v: 0, type: "connections", t: 1, components: [] }));
    expect(panel.types()).toEqual([]);
  });
});

describe("calibration", () => {
  it("stores accepted corners and passes them to the game", () => {
    const panel = loggedInPanel();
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
    const panel = loggedInPanel();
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

  it("tells panels at once when a status changes, but not for every heartbeat", () => {
    const panel = loggedInPanel();
    const game = connectAs("game");
    const status = (fields: object) =>
      hub.receive(
        game,
        JSON.stringify({ v: 0, type: "status", component: "game", ok: true, ...fields }),
      );
    status({ t: 1, mode: "dots" });
    panel.received = [];

    status({ t: 2, mode: "dots" });
    status({ t: 3, mode: "dots", detection_rate: 12 });
    status({ t: 4, mode: "dots", detection_rate: 13 });
    const heartbeats = panel.received.length;
    expect(heartbeats).toBe(0);

    status({ t: 5, mode: "constellation" });
    expect(panel.received).toHaveLength(1);
    expect(JSON.stringify(panel.received[0])).toContain('"mode":"constellation"');
  });

  it("tells panels when a component disconnects", () => {
    const panel = loggedInPanel();
    const vision = connectAs("vision");
    hub.removeClient(vision);
    const last = panel.received.at(-1);
    expect(last?.type).toBe("connections");
    if (last?.type !== "connections") return;
    expect(last.components.map((c) => c.component)).toEqual(["panel"]);
  });
});

describe("panel login (SPEC.md P-6)", () => {
  it("accepts the right password, then brings the panel up to date", () => {
    const panel = connectAs("panel");
    hub.receive(panel, JSON.stringify({ v: 0, type: "auth", password: PASSWORD }));
    expect(panel.received[0]).toEqual({ v: 0, type: "auth_result", ok: true });
    expect(panel.types()).toEqual(["auth_result", "settings", "connections"]);
  });

  it("tells a panel nothing before it logs in", () => {
    const panel = new FakeConnection();
    hub.addClient(panel);
    hub.receive(panel, JSON.stringify({ v: 0, type: "hello", component: "panel" }));
    const vision = connectAs("vision");
    hub.receive(
      vision,
      JSON.stringify({ v: 0, type: "corners_result", t: 1, corners: null, message: "none" }),
    );
    hub.receive(
      loggedInPanel(),
      JSON.stringify({ v: 0, type: "update_settings", settings: { volume: 10 } }),
    );
    hub.broadcastConnections();
    expect(panel.received).toEqual([]);
  });

  const COMMANDS = [
    { type: "set_mode", mode: "constellation" },
    { type: "reset_mode" },
    { type: "end_game" },
    { type: "go_to_lobby" },
    { type: "close_exhibit" },
    { type: "set_detector", detector: "background" },
    { type: "relearn_background" },
    { type: "request_corners" },
    { type: "set_calibration", corners: CORNERS },
    { type: "set_explain_view", enabled: true },
    { type: "set_preview", enabled: true },
    { type: "update_settings", settings: { live_image: "raw" } },
  ];

  it("covers every command the panel can send", () => {
    const staffOnly = Object.entries(ROUTES).filter(([, route]) => route.staffOnly);
    expect(staffOnly.map(([type]) => type).sort()).toEqual(COMMANDS.map((c) => c.type).sort());
  });

  it.each(COMMANDS)("refuses $type from anyone who hasn't logged in", (command) => {
    let closed = false;
    hub = new Hub(store, {
      password: PASSWORD,
      log: () => {},
      closeExhibit: () => (closed = true),
    });
    const vision = connectAs("vision");
    const game = connectAs("game");
    for (const stranger of [connectAs("panel"), connectAs("tool")]) {
      hub.receive(stranger, JSON.stringify({ v: 0, ...command }));
      expect(stranger.received).toEqual([
        {
          v: 0,
          type: "error",
          message: "Log in on the operator panel first.",
          rejected_type: command.type,
        },
      ]);
    }
    expect([...vision.received, ...game.received]).toEqual([]);
    expect(closed).toBe(false);
    expect(store.get()).toEqual({});
  });

  it("rejects a wrong password, and keeps camera images away", () => {
    const vision = connectAs("vision");
    const panel = connectAs("panel");
    hub.receive(panel, JSON.stringify({ v: 0, type: "auth", password: "guess" }));
    expect(panel.received).toEqual([
      { v: 0, type: "auth_result", ok: false, message: "Wrong password." },
    ]);

    panel.received = [];
    hub.receive(vision, JSON.stringify({ ...EXPLAIN_FRAME, type: "preview_frame" }));
    expect(panel.types()).toEqual([]);
  });

  it("never writes the password to the log", () => {
    const panel = connectAs("panel");
    hub.receive(panel, JSON.stringify({ v: 0, type: "auth", password: PASSWORD }));
    hub.receive(panel, JSON.stringify({ v: 0, type: "auth", password: "a wrong guess" }));
    expect(logs.join("\n")).not.toContain(PASSWORD);
    expect(logs.join("\n")).not.toContain("a wrong guess");
  });

  it("logs out after a later wrong password", () => {
    const vision = connectAs("vision");
    const panel = loggedInPanel();
    hub.receive(panel, JSON.stringify({ v: 0, type: "auth", password: "oops" }));
    panel.received = [];
    hub.receive(vision, JSON.stringify({ ...EXPLAIN_FRAME, type: "preview_frame" }));
    expect(panel.types()).toEqual([]);
  });

  it("lets nobody log in when no password is set", () => {
    hub = new Hub(store, { log: (text) => logs.push(text) });
    const panel = connectAs("panel");
    hub.receive(panel, JSON.stringify({ v: 0, type: "auth", password: "anything" }));
    expect(panel.received[0]).toMatchObject({ type: "auth_result", ok: false });
    expect(logs.some((line) => line.includes("PANEL_PASSWORD"))).toBe(true);
  });

  it("only lets panels log in", () => {
    const game = connectAs("game");
    hub.receive(game, JSON.stringify({ v: 0, type: "auth", password: PASSWORD }));
    expect(game.received[0]).toMatchObject({ type: "auth_result", ok: false });
  });
});

describe("settings (SPEC.md S-3)", () => {
  it("sends the current settings to every component but a panel when it connects", () => {
    for (const component of ["vision", "game", "tool"]) {
      const connection = new FakeConnection();
      hub.addClient(connection);
      hub.receive(connection, JSON.stringify({ v: 0, type: "hello", component }));
      expect(connection.received).toContainEqual({
        v: 0,
        type: "settings",
        settings: DEFAULT_SETTINGS,
      });
    }
  });

  it("lets a logged-in panel change settings, saves them and tells everyone", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    const panel = loggedInPanel();

    hub.receive(
      panel,
      JSON.stringify({ v: 0, type: "update_settings", settings: { live_image: "hidden" } }),
    );

    const expected = {
      v: 0,
      type: "settings",
      settings: { ...DEFAULT_SETTINGS, live_image: "hidden" },
    };
    expect(vision.received).toEqual([expected]);
    expect(game.received).toEqual([expected]);
    expect(panel.received).toEqual([expected]);
    expect(store.settings().live_image).toBe("hidden");
  });

  it("rejects invalid settings without changing anything", () => {
    const panel = loggedInPanel();
    hub.receive(
      panel,
      JSON.stringify({
        v: 0,
        type: "update_settings",
        settings: { floor: { width: -1, height: 3 } },
      }),
    );
    expect(panel.types()).toEqual(["error"]);
    expect(store.settings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe("logging for diagnosing problems later (SPEC.md R-5)", () => {
  const status = (fields: object) =>
    JSON.stringify({ v: 0, type: "status", t: 1, ok: true, ...fields });

  it("logs when a component starts or stops working and mode changes, not every status", () => {
    const game = connectAs("game");
    logs = [];
    hub.receive(game, status({ component: "game", mode: "dots" }));
    hub.receive(game, status({ component: "game", mode: "dots" }));
    hub.receive(game, status({ component: "game", mode: "constellation" }));
    hub.receive(
      game,
      status({ component: "game", mode: "constellation", ok: false, message: "No camera" }),
    );
    expect(logs).toEqual([
      "game is working: -",
      "game mode is dots",
      "game mode is constellation",
      "game has a problem: No camera",
    ]);
  });

  it("logs vision's detector changes", () => {
    const vision = connectAs("vision");
    logs = [];
    hub.receive(vision, status({ component: "vision", detector: "background" }));
    hub.receive(vision, status({ component: "vision", detector: "dark_blobs" }));
    expect(logs).toEqual([
      "vision is working: -",
      "vision detector is background",
      "vision detector is dark_blobs",
    ]);
  });

  it("logs staff commands", () => {
    const panel = loggedInPanel();
    logs = [];
    hub.receive(panel, JSON.stringify({ v: 0, type: "set_mode", mode: "constellation" }));
    hub.receive(panel, JSON.stringify({ v: 0, type: "relearn_background" }));
    expect(logs).toEqual([
      'panel sent set_mode {"mode":"constellation"}',
      "panel sent relearn_background {}",
    ]);
  });
});

describe("pictures for a mode (SPEC.md C-4a)", () => {
  const status = (wanted: boolean) =>
    JSON.stringify({
      v: 0,
      type: "status",
      t: 1,
      component: "game",
      ok: true,
      explain_frames_wanted: wanted,
    });
  const view = (enabled: boolean) => JSON.stringify({ v: 0, type: "set_explain_view", enabled });
  const told = (connection: FakeConnection) =>
    connection.received.flatMap((m) => (m.type === "set_explain_view" ? [m.enabled] : []));

  it("switches them on in vision while the game wants them, without the camera view", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    for (const wanted of [false, true, true, false]) hub.receive(game, status(wanted));
    expect(told(vision)).toEqual([true, false]);
    expect(told(game)).toEqual([]);
  });

  it("keeps them on until neither staff nor the game needs them", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    const panel = loggedInPanel();
    hub.receive(panel, view(true));
    hub.receive(game, status(true));
    hub.receive(panel, view(false));
    expect(told(vision)).toEqual([true]);
    hub.receive(game, status(false));
    expect(told(vision)).toEqual([true, false]);
  });

  const preview = (enabled: boolean) => JSON.stringify({ v: 0, type: "set_preview", enabled });
  const previews = (connection: FakeConnection) =>
    connection.received.flatMap((m) => (m.type === "set_preview" ? [m.enabled] : []));

  it("previews on a panel without the game hearing about it (SPEC.md P-14)", () => {
    const vision = connectAs("vision");
    const game = connectAs("game");
    const panel = loggedInPanel();
    hub.receive(panel, preview(true));
    expect(vision.received).toEqual([{ v: 0, type: "set_preview", enabled: true }]);
    expect(game.received).toEqual([]);
    hub.receive(panel, view(true)); // and on the wall as well
    hub.receive(panel, preview(false));
    expect(told(vision)).toEqual([true]);
    expect(previews(vision)).toEqual([true, false]);
  });

  it("previews until the last panel stops or goes away", () => {
    const vision = connectAs("vision");
    const [first, second] = [loggedInPanel(), loggedInPanel()];
    hub.receive(first, preview(true));
    hub.receive(second, preview(true));
    hub.receive(first, preview(false));
    expect(previews(vision)).toEqual([true]);
    const restarted = new FakeConnection();
    hub.addClient(restarted);
    hub.receive(restarted, JSON.stringify({ v: 0, type: "hello", component: "vision" }));
    expect(previews(restarted)).toEqual([true]);
    hub.removeClient(second);
    expect(previews(vision)).toEqual([true, false]);
  });

  it("tells vision when it reconnects, and stops when the game page goes away", () => {
    const game = connectAs("game");
    hub.receive(game, status(true));
    const vision = new FakeConnection();
    hub.addClient(vision);
    hub.receive(vision, JSON.stringify({ v: 0, type: "hello", component: "vision" }));
    expect(told(vision)).toEqual([true]);
    hub.removeClient(game);
    expect(told(vision)).toEqual([true, false]);
  });

  it("ignores a game page on another device, which may not see pictures", () => {
    const vision = connectAs("vision");
    hub.receive(connectAs("game", { onThisComputer: false }), status(true));
    expect(told(vision)).toEqual([]);
  });
});

describe("the camera view (SPEC.md C-4a)", () => {
  const set = (enabled: boolean) => JSON.stringify({ v: 0, type: "set_explain_view", enabled });

  /** What a component is told about how-it-works when it connects. */
  function toldOnConnect(component: string): boolean[] {
    const connection = new FakeConnection();
    hub.addClient(connection);
    hub.receive(connection, JSON.stringify({ v: 0, type: "hello", component }));
    return connection.received.flatMap((m) => (m.type === "set_explain_view" ? [m.enabled] : []));
  }

  it("tells vision and the game whether it is on when they connect", () => {
    const panel = loggedInPanel();
    for (const enabled of [true, false]) {
      hub.receive(panel, set(enabled));
      expect(toldOnConnect("vision")).toEqual([enabled]);
      expect(toldOnConnect("game")).toEqual([enabled]);
    }
  });

  it("is off after a server restart, and not told to panels or tools", () => {
    expect(toldOnConnect("game")).toEqual([false]);
    expect(toldOnConnect("panel")).toEqual([]);
    expect(toldOnConnect("tool")).toEqual([]);
  });
});

describe("hasLocalGame (SPEC.md R-2)", () => {
  it("is true only while a game page on this computer keeps talking", () => {
    let now = 1000;
    hub = new Hub(store, { now: () => now, log: () => {} });
    connectAs("game", { onThisComputer: false });
    connectAs("panel");
    expect(hub.hasLocalGame()).toBe(false);

    const game = connectAs("game");
    expect(hub.hasLocalGame()).toBe(true);

    now += GAME_SILENT_AFTER_SECONDS + 1;
    expect(hub.hasLocalGame()).toBe(false);
    hub.receive(
      game,
      JSON.stringify({ v: 0, type: "status", t: now, component: "game", ok: true }),
    );
    expect(hub.hasLocalGame()).toBe(true);

    hub.removeClient(game);
    expect(hub.hasLocalGame()).toBe(false);
  });
});
