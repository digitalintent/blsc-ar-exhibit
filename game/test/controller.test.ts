import { afterEach, describe, expect, it, vi } from "vitest";
import { createMessage, DEFAULT_SETTINGS, validateMessage, type Corners } from "@blsc/contract";
import { FROZEN_AFTER_SECONDS, GameController, RELOAD_AFTER_SECONDS } from "../src/controller.ts";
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

  it("reports the how-it-works view as it is switched on and off", () => {
    const { controller } = setup();
    controller.handle(createMessage("set_explain_view", { enabled: true }), 0);
    expect(controller.status().explain_view).toBe(true);
    controller.handle(
      createMessage("explain_frame", {
        t: 0,
        detector: "background",
        frame: [320, 240],
        format: "jpeg",
        image: "AAAA",
      }),
      1,
    );
    expect(controller.explain.state(1)).toBe("showing");
    controller.handle(createMessage("set_explain_view", { enabled: false }), 2);
    expect(controller.status().explain_view).toBe(false);
    expect(controller.explain.picture).toBeNull();
  });

  it("shows attract after the timeout from settings, and restarts the mode for the next group", () => {
    const { controller, started } = setup();
    const settings = { ...DEFAULT_SETTINGS, attract_after_seconds: 10 };
    controller.handle(createMessage("settings", { settings }), 0);
    const person = createMessage("detections", {
      t: 0,
      detector: "simulated",
      frame: [640, 480],
      detections: [{ kind: "person", x: 0.5, y: 0.5, confidence: null }],
    });
    const nobody = { ...person, detections: [] };

    // Someone plays for a second: attract goes away.
    for (let t = 0; t <= 1; t += 0.1) {
      controller.handle(person, t);
      controller.tick(t);
    }
    expect(controller.attract.showing).toBe(false);

    // They leave. Vision keeps sending empty detections.
    for (let t = 1.1; t <= 12; t += 0.1) {
      controller.handle(nobody, t);
      controller.tick(t);
    }
    expect(controller.attract.showing).toBe(true);

    // A new group arrives: back to play, with a fresh game.
    for (let t = 12.1; t <= 13; t += 0.1) {
      controller.handle(person, t);
      controller.tick(t);
    }
    expect(controller.attract.showing).toBe(false);
    expect(started).toEqual(["dots", "dots"]);
  });

  it("shows attract, waiting for the camera, when detections stop", () => {
    const { controller } = setup();
    const person = createMessage("detections", {
      t: 0,
      detector: "simulated",
      frame: [640, 480],
      detections: [{ kind: "person", x: 0.5, y: 0.5, confidence: null }],
    });
    for (let t = 0; t <= 1; t += 0.1) {
      controller.handle(person, t);
      controller.tick(t);
    }
    expect(controller.attract.showing).toBe(false);
    controller.tick(3); // nothing for 2 s
    expect(controller.attract.showing).toBe(true);
    expect(controller.attract.waitingForCamera).toBe(true);
  });

  it("switches the mode underneath attract on set_mode", () => {
    const { controller, started } = setup();
    expect(controller.attract.showing).toBe(true);
    controller.handle(createMessage("set_mode", { mode: "test" }), 0);
    expect(started).toEqual(["dots", "test"]);
    expect(controller.attract.showing).toBe(true);
  });

  it("ignores messages meant for other components", () => {
    const { controller } = setup();
    expect(() => controller.handle(createMessage("request_corners", {}), 0)).not.toThrow();
  });
});

describe("GameController drawing watchdog", () => {
  it("is happy before the first frame, while Phaser starts up", () => {
    const { controller } = setup();
    expect(controller.stoppedDrawing(1000, RELOAD_AFTER_SECONDS)).toBe(false);
    expect(controller.status(1000).ok).toBe(true);
  });

  it("is happy while frames keep coming", () => {
    const { controller } = setup();
    for (let t = 0; t <= 10; t += 1 / 60) controller.tick(t);
    expect(controller.stoppedDrawing(10.1, RELOAD_AFTER_SECONDS)).toBe(false);
    expect(controller.status(10.1).ok).toBe(true);
  });

  it("reports a problem when frames stop, then asks for a reload", () => {
    const { controller } = setup();
    controller.tick(0);
    const frozen = controller.status(FROZEN_AFTER_SECONDS + 0.1);
    expect(frozen.ok).toBe(false);
    expect(frozen.message).toMatch(/stopped drawing/);
    expect(controller.stoppedDrawing(FROZEN_AFTER_SECONDS + 0.1, RELOAD_AFTER_SECONDS)).toBe(false);
    expect(controller.stoppedDrawing(RELOAD_AFTER_SECONDS + 0.1, RELOAD_AFTER_SECONDS)).toBe(true);
  });

  it("reports the frozen picture alongside other problems, in a valid status", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { controller } = setup();
    controller.handle(createMessage("set_calibration", { corners: BAD_CORNERS }), 0);
    controller.tick(0);
    const status = controller.status(10);
    expect(status.message).toMatch(/stopped drawing.*Calibration refused/);
    const message = createMessage("status", { t: 10, component: "game", ...status });
    expect(validateMessage(message)).toMatchObject({ ok: true });
  });

  it("doesn't count a hidden page as frozen", () => {
    const { controller } = setup();
    controller.tick(0);
    // The browser draws nothing while the page is hidden; the watchdog says so.
    for (let t = 0; t <= 60; t += 0.5) controller.pageHidden(t);
    expect(controller.stoppedDrawing(60.5, RELOAD_AFTER_SECONDS)).toBe(false);
    expect(controller.status(60.5).ok).toBe(true);
  });
});
