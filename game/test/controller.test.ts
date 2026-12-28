import { afterEach, describe, expect, it, vi } from "vitest";
import { createMessage, DEFAULT_SETTINGS, validateMessage, type Corners } from "@blsc/contract";
import { FROZEN_AFTER_SECONDS, GameController, RELOAD_AFTER_SECONDS } from "../src/controller.ts";
import { pictureRect } from "../src/explain.ts";
import { Floor } from "../src/floor.ts";
import type { FloorPoint, ModeInfo } from "../src/modes/api.ts";
import { lobbyPlaces } from "../src/shell/lobby.ts";
import {
  DWELL_SECONDS,
  GAME_EMPTY_SECONDS,
  INTRO_SECONDS,
  LEAVING_SECONDS,
} from "../src/shell/timings.ts";
import { tutorialCircles } from "../src/shell/tutorial.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

const MODES: ModeInfo[] = [
  { id: "dots", name: "Dots", category: "cooperative", description: "Dots.", inLobby: false },
  { id: "test", name: "Test", category: "game", description: "A test mode." },
  {
    id: "tour",
    name: "Tour",
    category: "game",
    description: "A guide.",
    guide: true,
    inLobby: false,
  },
];
const SCREEN = { width: 1280, height: 720 };
const MIDDLE = { x: 2, y: 1.5 };

/** People at these places on the default floor, as vision would report them. */
function detections(people: FloorPoint[]) {
  const { width, height } = DEFAULT_SETTINGS.floor;
  return createMessage("detections", {
    t: 0,
    detector: "simulated",
    frame: [640, 480],
    detections: people.map(({ x, y }) => ({
      kind: "person" as const,
      x: x / width,
      y: y / height,
      confidence: null,
    })),
  });
}

function setup() {
  /** What the controller asked Phaser to do. */
  const scenes: string[] = [];
  const control = (action: string) => (id: string) => void scenes.push(`${action} ${id}`);
  const controller = new GameController(new Floor(), MODES, {
    start: control("start"),
    pause: control("pause"),
    resume: control("resume"),
    stop: control("stop"),
  });
  let now = 0;
  /** Run at 20 frames a second. People null means vision sends nothing. */
  const run = (seconds: number, people: FloorPoint[] | null) => {
    for (let i = 0; i < Math.round(seconds * 20); i += 1) {
      now += 0.05;
      if (people) controller.handle(detections(people), now);
      controller.floor.advance(0.05);
      controller.tick(now, SCREEN);
    }
  };
  return { controller, scenes, run };
}

/** Straight into a game, the way staff would start it. */
function playing() {
  const exhibit = setup();
  exhibit.run(0.1, []);
  exhibit.controller.handle(createMessage("set_mode", { mode: "test" }), 0);
  exhibit.run(INTRO_SECONDS + 0.1, [MIDDLE]);
  expect(exhibit.controller.shell.state).toBe("playing");
  return exhibit;
}

const BAD_CORNERS: Corners = [
  [0.5, 0.5],
  [0.5, 0.5],
  [0.5, 0.5],
  [0.5, 0.5],
];

describe("GameController", () => {
  it("reports a status the contract accepts, with the modes and the shell's state", () => {
    const { controller } = playing();
    const status = controller.status(0);
    expect(status).toMatchObject({ mode: "test", explain_view: false, shell_state: "playing" });
    expect(status.modes!.map((mode) => mode.id)).toEqual(["dots", "test", "tour"]);
    const message = createMessage("status", { t: 0, component: "game", ...status });
    expect(validateMessage(message)).toMatchObject({ ok: true });
  });

  it("starts a mode's scene only once its intro is over, and stops it afterwards", () => {
    const { controller, scenes, run } = setup();
    run(0.1, []);
    controller.handle(createMessage("set_mode", { mode: "test" }), 0);
    expect(controller.status().mode).toBe("test");
    run(INTRO_SECONDS - 0.5, [MIDDLE]);
    expect(scenes).toEqual([]);
    run(1, [MIDDLE]);
    expect(scenes).toEqual(["start test"]);
    controller.handle(createMessage("end_game", {}), 0);
    expect(scenes).toEqual(["start test", "stop test"]);
    expect(controller.shell.state).toBe("wrap_up");
  });

  it("ends the game when the mode says it has finished, and keeps the result", () => {
    const { controller, scenes, run } = playing();
    controller.report = { score: { label: "Skies", value: 6 }, result: "Six!", finished: true };
    run(0.1, [MIDDLE]);
    expect(controller.shell.state).toBe("wrap_up");
    expect(controller.report.score?.value).toBe(6);
    expect(scenes).toEqual(["start test", "stop test"]);
    // The old result doesn't end the next game.
    controller.handle(createMessage("set_mode", { mode: "test" }), 0);
    run(INTRO_SECONDS + 1, [MIDDLE]);
    expect(controller.shell.state).toBe("playing");
  });

  it("restarts the game from its intro on reset_mode", () => {
    const { controller, scenes, run } = playing();
    controller.handle(createMessage("reset_mode", {}), 0);
    run(INTRO_SECONDS + 0.1, [MIDDLE]);
    expect(scenes).toEqual(["start test", "stop test", "start test"]);
  });

  it("goes to the lobby on go_to_lobby", () => {
    const { controller, scenes } = playing();
    controller.handle(createMessage("go_to_lobby", {}), 0);
    expect(controller.shell.state).toBe("lobby");
    expect(scenes).toEqual(["start test", "stop test"]);
  });

  it("ignores set_mode for an unknown mode", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { controller } = playing();
    controller.handle(createMessage("set_mode", { mode: "nope" }), 0);
    expect(controller.status()).toMatchObject({ mode: "test", shell_state: "playing" });
  });

  it("pauses a game everyone has left, and carries on if they come back", () => {
    const { controller, scenes, run } = playing();
    run(GAME_EMPTY_SECONDS + 1, []);
    expect(scenes).toEqual(["start test", "pause test"]);
    run(0.2, [MIDDLE]);
    expect(controller.shell.state).toBe("playing");
    expect(scenes).toEqual(["start test", "pause test", "resume test"]);
  });

  it("pauses only once if the camera is lost during the countdown", () => {
    const { controller, scenes, run } = playing();
    run(GAME_EMPTY_SECONDS + 1, []);
    run(5, null);
    expect(controller.shell.state).toBe("camera_lost");
    run(0.5, [MIDDLE]);
    expect(scenes).toEqual(["start test", "pause test", "resume test"]);
  });

  it("saves a score when the game ends or its group leaves, but not when staff move on", () => {
    const report = { score: { label: "Points", value: 6 } };
    const ended = playing();
    ended.controller.report = report;
    ended.controller.shell.endGame();
    expect(ended.controller.entry).toMatchObject({ mode: "test", score: 6 });

    const left = playing();
    left.controller.report = report;
    left.run(GAME_EMPTY_SECONDS + LEAVING_SECONDS + 1, []);
    expect(left.controller.shell.state).toBe("wrap_up");
    expect(left.controller.entry).toMatchObject({ mode: "test", score: 6 });
    expect(left.scenes.at(-1)).toBe("stop test");

    const moved = playing();
    moved.controller.report = report;
    moved.controller.shell.goToLobby();
    expect(moved.controller.best.board("test")).toHaveLength(0);
  });

  it("moves the floor out from under the how-it-works picture during a game", () => {
    const { controller, run } = playing();
    controller.handle(createMessage("set_explain_view", { enabled: true }), 0);
    run(1, [MIDDLE]);
    const { floor } = controller.stage.layout;
    const right = floor.left + controller.floor.size.width * floor.scale;
    expect(right).toBeLessThanOrEqual(pictureRect(SCREEN, controller.explain.frameSize()).x);
  });

  it("doesn't put a group that scored nothing on the board", () => {
    const { controller } = playing();
    controller.report = { score: { label: "Points", value: 0 } };
    controller.shell.endGame();
    expect(controller.entry).toBeNull();
    expect(controller.best.board("test")).toHaveLength(0);
  });

  it("pauses the game while the camera is lost, then carries on", () => {
    const { controller, scenes, run } = playing();
    run(5, null);
    expect(controller.shell.state).toBe("camera_lost");
    run(0.5, [MIDDLE]);
    expect(controller.shell.state).toBe("playing");
    expect(scenes).toEqual(["start test", "pause test", "resume test"]);
  });

  it("lets a visitor get from attract to a game by walking about", () => {
    const { controller, run } = setup();
    const { floor } = DEFAULT_SETTINGS;
    run(1, []);
    run(1, [MIDDLE]);
    expect(controller.shell.state).toBe("tutorial");
    run(DWELL_SECONDS + 0.5, [tutorialCircles(floor).practice]);
    expect(controller.shell.state).toBe("lobby");

    const { games, spot } = lobbyPlaces(1, floor);
    const game = games[0]!;
    run(1, [spot]);
    expect(controller.lobby.ring.hasWearer).toBe(true);
    for (let share = 0; share <= 1; share += 0.05) {
      const x = spot.x + (game.x - spot.x) * share;
      const y = spot.y + (game.y - spot.y) * share;
      run(0.1, [{ x, y }]);
    }
    run(DWELL_SECONDS + 0.5, [game]);
    expect(controller.shell).toMatchObject({ state: "intro", mode: "test" });
  });

  it("applies the shell's settings, and ignores circles while choosing is off", () => {
    const { controller, run } = setup();
    const settings = { ...DEFAULT_SETTINGS, floor_choices: false, locked_mode: "test" };
    controller.handle(createMessage("settings", { settings }), 0);
    run(1, []);
    run(1, [MIDDLE]);
    run(DWELL_SECONDS + 1, [tutorialCircles(settings.floor).practice]);
    expect(controller.shell.state).toBe("tutorial");
    run(8, [MIDDLE]);
    expect(controller.shell).toMatchObject({ state: "intro", mode: "test", lockedMode: "test" });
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
    for (let t = 0; t <= 10; t += 1 / 60) controller.tick(t, SCREEN);
    expect(controller.stoppedDrawing(10.1, RELOAD_AFTER_SECONDS)).toBe(false);
    expect(controller.status(10.1).ok).toBe(true);
  });

  it("reports a problem when frames stop, then asks for a reload", () => {
    const { controller } = setup();
    controller.tick(0, SCREEN);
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
    controller.tick(0, SCREEN);
    const status = controller.status(10);
    expect(status.message).toMatch(/stopped drawing.*Calibration refused/);
    const message = createMessage("status", { t: 10, component: "game", ...status });
    expect(validateMessage(message)).toMatchObject({ ok: true });
  });

  it("doesn't count a hidden page as frozen", () => {
    const { controller } = setup();
    controller.tick(0, SCREEN);
    // The browser draws nothing while the page is hidden; the watchdog says so.
    for (let t = 0; t <= 60; t += 0.5) controller.pageHidden(t);
    expect(controller.stoppedDrawing(60.5, RELOAD_AFTER_SECONDS)).toBe(false);
    expect(controller.status(60.5).ok).toBe(true);
  });
});

describe("a guide, such as how it works (SH-17)", () => {
  function guiding() {
    const exhibit = setup();
    exhibit.run(0.1, []);
    exhibit.controller.handle(createMessage("set_mode", { mode: "tour" }), 0);
    exhibit.run(INTRO_SECONDS + 1, [MIDDLE]);
    expect(exhibit.controller.guiding).toBe(true);
    return exhibit;
  }

  it("has the whole screen and asks for pictures only while it shows", () => {
    const { controller, run } = guiding();
    expect(controller.stage.layout).toMatchObject({ left: 0, right: 0 });
    expect(controller.status(0)).toMatchObject({
      explain_frames_wanted: true,
      explain_view: false,
    });
    controller.handle(createMessage("go_to_lobby", {}), 0);
    run(1, [MIDDLE]);
    expect(controller.stage.layout.left).toBeGreaterThan(300);
    expect(controller.status(0)).toMatchObject({ explain_frames_wanted: false });
    expect(controller.explain.picture).toBeNull();
  });

  it("goes back to the lobby when it finishes, with no wrap-up", () => {
    const { controller, run } = guiding();
    controller.report = { finished: true };
    run(0.1, [MIDDLE]);
    expect(controller.shell.state).toBe("lobby");
    expect(controller.entry).toBeNull();
  });

  it("goes to attract when everyone leaves", () => {
    const { controller, run } = guiding();
    run(GAME_EMPTY_SECONDS + LEAVING_SECONDS + 1, []);
    expect(controller.shell.state).toBe("attract");
  });
});
