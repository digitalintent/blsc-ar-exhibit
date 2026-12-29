import { describe, expect, it } from "vitest";
import { createMessage, type Connections, type Status } from "@blsc/contract";
import {
  cameraState,
  healthRows,
  NOTHING_CONNECTED,
  overview,
  problems,
  statusRows,
  type Overview,
  type Row,
} from "../src/status.ts";

const connections = (components: Connections["components"]): Connections => ({
  v: 0,
  type: "connections",
  t: 0,
  components,
});

const status = (fields: Partial<Status> & Pick<Status, "component">): Status => ({
  v: 0,
  type: "status",
  t: 0,
  ok: true,
  ...fields,
});

const row = (rows: Row[], label: string) => rows.find((r) => r.label === label);

describe("overview", () => {
  it("finds vision and game and lists other tools, but not panels", () => {
    const vision = status({ component: "vision", detector: "background" });
    const view = overview(
      connections([
        { component: "vision", connected: true, status: vision },
        { component: "game", connected: true },
        { component: "tool", name: "bots", connected: true },
        { component: "panel", connected: true },
      ]),
    );
    expect(view).toEqual({
      vision: { connected: true, status: vision },
      game: { connected: true },
      others: ["tool (bots)"],
    });
  });
});

describe("the camera while it starts", () => {
  const seen = (fields: Partial<Status>) =>
    overview(
      connections([
        {
          component: "vision",
          connected: true,
          status: status({
            component: "vision",
            cameras: [],
            camera_connected: true,
            camera_controls_locked: false,
            ...fields,
          }),
        },
      ]),
    );

  it("says so instead of OK, and doesn't complain about the controls yet", () => {
    const starting = seen({ camera_starting: true });
    expect(row(healthRows(true, starting), "Camera")?.value).toBe("starting…");
    expect(row(statusRows(starting), "Camera")?.value).toBe("Starting…");
    expect(problems(true, starting)).toEqual([]);
    expect(problems(true, seen({ camera_starting: false }))).toHaveLength(1);
  });

  it("is described beside the setting, if there is a camera to choose", () => {
    expect(cameraState(true, seen({ camera_starting: true }))).toContain("starting");
    expect(cameraState(true, seen({}))).toContain("working");
    expect(cameraState(true, seen({ camera_connected: false }))).toContain("No picture");
    expect(cameraState(true, NOTHING_CONNECTED)).toBe("");
    expect(cameraState(false, seen({}))).toBe("");
  });
});

describe("statusRows", () => {
  it("says clearly when nothing is connected (SPEC.md P-5)", () => {
    const rows = statusRows(NOTHING_CONNECTED);
    expect(row(rows, "Vision")).toEqual({
      label: "Vision",
      value: "Not connected",
      state: "missing",
    });
    expect(row(rows, "Game")).toEqual({ label: "Game", value: "Not connected", state: "missing" });
    expect(rows.map((r) => r.label)).toEqual([
      "Vision",
      "Game",
      "Camera",
      "Camera controls",
      "Detector",
      "Detection rate",
      "Mode",
      "Now showing",
      "Camera view",
    ]);
    expect(rows.slice(2).every((r) => r.value === "Unknown")).toBe(true);
  });

  it("shows vision and game details", () => {
    const rows = statusRows(
      overview(
        connections([
          {
            component: "vision",
            connected: true,
            status: status({
              component: "vision",
              camera_connected: true,
              camera_controls_locked: true,
              detector: "background",
              detection_rate: 29.6,
            }),
          },
          {
            component: "game",
            connected: true,
            status: status({
              component: "game",
              mode: "dots",
              modes: [{ id: "dots", name: "Dots", category: "game" }],
              explain_view: true,
              shell_state: "lobby",
            }),
          },
        ]),
      ),
    );
    expect(row(rows, "Vision")?.value).toBe("Connected");
    expect(row(rows, "Camera")).toMatchObject({ value: "Connected", state: "ok" });
    expect(row(rows, "Camera controls")).toMatchObject({ value: "Locked", state: "ok" });
    expect(row(rows, "Detector")?.value).toBe("background");
    expect(row(rows, "Detection rate")?.value).toBe("30 per second");
    expect(row(rows, "Mode")?.value).toBe("Dots");
    expect(row(rows, "Camera view")?.value).toBe("On");
    expect(row(rows, "Now showing")?.value).toBe("Lobby");
  });

  it("flags problems", () => {
    const rows = statusRows(
      overview(
        connections([
          {
            component: "vision",
            connected: true,
            status: status({
              component: "vision",
              ok: false,
              message: "Camera unplugged",
              camera_connected: false,
              camera_controls_locked: false,
              detection_rate: 0,
            }),
          },
        ]),
      ),
    );
    expect(row(rows, "Vision")).toEqual({
      label: "Vision",
      value: "Problem: Camera unplugged",
      state: "problem",
    });
    expect(row(rows, "Camera")?.state).toBe("problem");
    expect(row(rows, "Camera controls")?.state).toBe("problem");
    expect(row(rows, "Detection rate")?.state).toBe("problem");
    expect(row(rows, "Game")?.state).toBe("missing");
  });

  it("shows a mode's id when the game doesn't list it", () => {
    const rows = statusRows(
      overview(
        connections([
          { component: "game", connected: true, status: status({ component: "game", mode: "x" }) },
        ]),
      ),
    );
    expect(row(rows, "Mode")?.value).toBe("x");
  });

  it("lists developer tools", () => {
    const rows = statusRows(
      overview(connections([{ component: "tool", name: "mouse", connected: true }])),
    );
    expect(row(rows, "tool (mouse)")).toEqual({
      label: "tool (mouse)",
      value: "Connected",
      state: "ok",
    });
  });
});

describe("top bar and problems", () => {
  const working: Overview = {
    others: [],
    game: {
      connected: true,
      status: createMessage("status", { t: 1, component: "game", ok: true }),
    },
    vision: {
      connected: true,
      status: createMessage("status", {
        t: 1,
        component: "vision",
        ok: true,
        camera_connected: true,
        camera_controls_locked: true,
        detection_rate: 29.6,
      }),
    },
  };

  it("shows everything OK, with the detection rate, and no problems", () => {
    const rows = healthRows(true, working);
    expect(rows.map((row) => row.label)).toEqual([
      "Server",
      "Game",
      "Vision",
      "Camera",
      "Detections",
    ]);
    expect(rows.every((row) => row.state === "ok")).toBe(true);
    expect(rows.at(-1)!.value).toBe("30/s");
    expect(problems(true, working)).toEqual([]);
  });

  it("explains problems in full", () => {
    const status = { ...working.vision.status!, ok: false, message: "Camera unplugged." };
    const view = {
      ...working,
      vision: { connected: true, status: { ...status, camera_controls_locked: false } },
    };
    expect(healthRows(true, view)[2]).toMatchObject({ label: "Vision", state: "problem" });
    expect(problems(true, view)).toHaveLength(2);
    expect(problems(true, view)[0]).toBe("Vision: Camera unplugged.");
  });

  it("says only that the server is gone when it is", () => {
    expect(healthRows(false, NOTHING_CONNECTED)).toHaveLength(1);
    expect(problems(false, NOTHING_CONNECTED)).toHaveLength(1);
  });
});
