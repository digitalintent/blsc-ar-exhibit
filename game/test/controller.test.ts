import { afterEach, describe, expect, it, vi } from "vitest";
import { createMessage, DEFAULT_SETTINGS, validateMessage, type Corners } from "@blsc/contract";
import { GameController } from "../src/controller.ts";
import { Floor } from "../src/floor.ts";
import type { ModeInfo } from "../src/modes/api.ts";
import { ModeSwitcher } from "../src/modes/switcher.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

const MODES: ModeInfo[] = [
  { id: "dots", name: "Dots", category: "cooperative", description: "Dots." },
  { id: "test", name: "Test", category: "game", description: "A test mode." },
];

function setup() {
  const started: string[] = [];
  const switcher = new ModeSwitcher(MODES, { start: (id) => started.push(id), stop: () => {} });
  const controller = new GameController(new Floor(), switcher);
  switcher.start();
  return { controller, started };
}

const BAD_CORNERS: Corners = [
  [0.5, 0.5],
  [0.5, 0.5],
  [0.5, 0.5],
  [0.5, 0.5],
];

describe("GameController", () => {
  it("reports a status the contract accepts, with the modes", () => {
    const { controller } = setup();
    const status = controller.status();
    expect(status).toMatchObject({ ok: true, mode: "dots", explain_view: false });
    expect(status.modes).toEqual(MODES);
    const message = createMessage("status", { t: 0, component: "game", ...status });
    expect(validateMessage(message)).toMatchObject({ ok: true });
  });

  it("switches mode on set_mode and reports it", () => {
    const { controller, started } = setup();
    controller.handle(createMessage("set_mode", { mode: "test" }), 0);
    expect(started).toEqual(["dots", "test"]);
    expect(controller.status().mode).toBe("test");
  });

  it("ignores set_mode for an unknown mode", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { controller, started } = setup();
    controller.handle(createMessage("set_mode", { mode: "nope" }), 0);
    expect(started).toEqual(["dots"]);
    expect(controller.status().mode).toBe("dots");
  });

  it("restarts the mode on reset_mode", () => {
    const { controller, started } = setup();
    controller.handle(createMessage("reset_mode", {}), 0);
    expect(started).toEqual(["dots", "dots"]);
  });

  it("passes detections to the floor", () => {
    const { controller } = setup();
    controller.handle(
      createMessage("detections", {
        t: 0,
        detector: "simulated",
        frame: [640, 480],
        detections: [{ kind: "person", x: 0.5, y: 0.5, confidence: null }],
      }),
      5,
    );
    expect(controller.floor.people(5)).toEqual([{ x: 2, y: 1.5 }]);
  });

  it("applies the floor size from settings", () => {
    const { controller } = setup();
    const settings = { ...DEFAULT_SETTINGS, floor: { width: 6, height: 5 } };
    controller.handle(createMessage("settings", { settings }), 0);
    expect(controller.floor.size).toEqual({ width: 6, height: 5 });
  });

  it("applies calibration, and reports refused corners until good ones arrive", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { controller } = setup();

    controller.handle(createMessage("set_calibration", { corners: BAD_CORNERS }), 0);
    const status = controller.status();
    expect(status.ok).toBe(false);
    expect(status.message).toMatch(/Calibration refused/);
    expect(
      validateMessage(createMessage("status", { t: 0, component: "game", ...status })),
    ).toMatchObject({
      ok: true,
    });

    // A good floor size doesn't hide the calibration problem.
    controller.handle(createMessage("settings", { settings: DEFAULT_SETTINGS }), 0);
    expect(controller.status().ok).toBe(false);

    const good: Corners = [
      [0.1, 0.1],
      [0.9, 0.1],
      [0.9, 0.9],
      [0.1, 0.9],
    ];
    controller.handle(createMessage("set_calibration", { corners: good }), 0);
    expect(controller.status()).toMatchObject({ ok: true });
    expect(controller.status().message).toBeUndefined();
  });

  it("ignores messages meant for other components", () => {
    const { controller } = setup();
    expect(() => controller.handle(createMessage("request_corners", {}), 0)).not.toThrow();
  });
});
