import { describe, expect, it } from "vitest";
import type { Connections } from "@blsc/contract";
import { statusRows } from "../src/status.ts";

const connections = (components: Connections["components"]): Connections => ({
  v: 0,
  type: "connections",
  t: 0,
  components,
});

describe("statusRows", () => {
  it("lists vision and game as missing when nothing is connected", () => {
    expect(statusRows(connections([]))).toEqual([
      { component: "vision", state: "missing", details: "Not connected" },
      { component: "game", state: "missing", details: "Not connected" },
    ]);
  });

  it("shows vision details and flags problems (SPEC.md P-5)", () => {
    const rows = statusRows(
      connections([
        { component: "game", connected: true },
        {
          component: "vision",
          connected: true,
          status: {
            v: 0,
            type: "status",
            t: 0,
            component: "vision",
            ok: false,
            message: "Camera unplugged",
            camera_connected: false,
            detector: "background",
            detection_rate: 0,
          },
        },
      ]),
    );
    expect(rows).toContainEqual({
      component: "vision",
      state: "problem",
      details: "Camera unplugged, camera NOT connected, detector: background, 0 detections/s",
    });
    expect(rows).toContainEqual({ component: "game", state: "ok", details: "Connected" });
  });

  it("shows developer tools by name and hides panels", () => {
    const rows = statusRows(
      connections([
        { component: "tool", name: "bots", connected: true },
        { component: "panel", connected: true },
      ]),
    );
    expect(rows.map((r) => r.component)).toEqual(["vision", "game", "tool (bots)"]);
  });
});
