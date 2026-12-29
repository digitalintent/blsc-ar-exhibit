import { describe, expect, it } from "vitest";
import { createMessage, DEFAULT_SETTINGS } from "@blsc/contract";
import { GameController } from "../../src/controller.ts";
import { Floor } from "../../src/floor.ts";
import type { FloorPoint, ModeInfo } from "../../src/modes/api.ts";
import { lobbyPlaces } from "../../src/shell/lobby.ts";
import { ShellSounds } from "../../src/shell/sounds.ts";
import {
  DWELL_SECONDS,
  GAME_EMPTY_SECONDS,
  INTRO_SECONDS,
  LEAVING_SECONDS,
  LOBBY_SECONDS,
} from "../../src/shell/timings.ts";
import { tutorialCircles } from "../../src/shell/tutorial.ts";
import { FakePlayer } from "../fakePlayer.ts";

const MODES: ModeInfo[] = [
  { id: "constellation", name: "Constellation", category: "cooperative", description: "Stars." },
];
const SIZE = DEFAULT_SETTINGS.floor;
const ASIDE = { x: SIZE.width / 2, y: SIZE.height / 2 + 0.3 };
const PRACTICE = tutorialCircles(SIZE).practice;
const { games, spot } = lobbyPlaces(1, SIZE);
const FRAME = 0.05;

function setup() {
  const nothing = () => {};
  const scenes = { start: nothing, pause: nothing, resume: nothing, stop: nothing };
  const controller = new GameController(new Floor(), MODES, scenes);
  const player = new FakePlayer();
  const sounds = new ShellSounds(controller, player);
  let now = 0;
  /** Run at 20 frames a second. People null means vision sends nothing. */
  const run = (seconds: number, people: FloorPoint[] | null, eachFrame = nothing) => {
    for (let i = 0; i < Math.round(seconds / FRAME); i += 1) {
      now += FRAME;
      if (people) {
        const message = createMessage("detections", {
          t: 0,
          detector: "simulated",
          frame: [640, 480],
          detections: people.map(({ x, y }) => ({
            kind: "person" as const,
            x: x / SIZE.width,
            y: y / SIZE.height,
            confidence: null,
          })),
        });
        controller.handle(message, now);
      }
      controller.floor.advance(FRAME);
      controller.tick(now, { width: 1280, height: 720 });
      sounds.update(now, FRAME);
      eachFrame();
    }
  };
  run(0.1, []);
  return { controller, player, run };
}

/** In the lobby, with the tutorial done and nothing remembered. */
function inLobby() {
  const exhibit = setup();
  exhibit.run(1, [ASIDE]);
  exhibit.controller.shell.finishTutorial();
  exhibit.run(0.1, [ASIDE]);
  expect(exhibit.controller.shell.state).toBe("lobby");
  exhibit.player.clear();
  return exhibit;
}

/** In a game that staff started. */
function playing() {
  const exhibit = setup();
  exhibit.controller.shell.staffChooseMode("constellation");
  exhibit.run(INTRO_SECONDS + 0.2, [ASIDE]);
  expect(exhibit.controller.shell.state).toBe("playing");
  exhibit.player.clear();
  return exhibit;
}

describe("around the games", () => {
  it("is silent on an empty floor, and says hello to whoever steps on", () => {
    const { player, run } = setup();
    run(20, []);
    expect(player.names).toEqual([]);
    run(1, [ASIDE]);
    expect(player.names).toEqual(["hello"]);
  });

  it("follows the tutorial's circle filling, then confirms it", () => {
    const { controller, player, run } = setup();
    run(1, [ASIDE]);
    run(DWELL_SECONDS + 1, [PRACTICE]);
    expect(controller.shell.state).toBe("lobby");
    expect(player.names).toEqual(["hello", "filling", "chosen"]);
    expect(player.stopped).toEqual([]);
  });

  it("stops filling when they step out", () => {
    const { player, run } = setup();
    run(1, [ASIDE]);
    run(1, [PRACTICE]);
    run(1, [ASIDE]);
    expect(player.names).toEqual(["hello", "filling"]);
    expect(player.stopped).toEqual(["filling"]);
  });

  it("marks picking up the red ring, choosing a game, and its intro", () => {
    const { controller, player, run } = inLobby();
    run(0.5, [spot]);
    expect(player.names).toEqual(["chooser"]);
    // Walk over slowly enough for the ring to follow.
    for (let i = 1; i <= 20; i += 1) {
      const share = i / 20;
      const x = spot.x + (games[0]!.x - spot.x) * share;
      run(0.1, [{ x, y: spot.y + (games[0]!.y - spot.y) * share }]);
    }
    run(DWELL_SECONDS + 0.5, [games[0]!]);
    expect(controller.shell.state).toBe("intro");
    expect(player.names).toEqual(["chooser", "filling", "chosen", "introConstellation"]);
  });

  it("doesn't say chosen when the lobby picks a game itself", () => {
    const { controller, player, run } = inLobby();
    run(LOBBY_SECONDS + 0.5, [ASIDE]);
    expect(controller.shell.state).toBe("intro");
    expect(player.names).toEqual(["introConstellation"]);
  });

  it("doesn't greet anyone when staff start a game on an empty floor", () => {
    const { controller, player, run } = setup();
    controller.shell.staffChooseMode("constellation");
    run(1, []);
    expect(player.names).toEqual(["introConstellation"]);
  });
});

describe("during a game", () => {
  it("hurries for the last five seconds, and stops if the round ends first", () => {
    const { controller, player, run } = playing();
    let left = 8;
    const countDown = () => {
      left -= FRAME;
      controller.report = { time: { left, total: 15 } };
    };
    run(2.5, [ASIDE], countDown);
    expect(player.names).toEqual([]);
    run(2, [ASIDE], countDown);
    expect(player.names).toEqual(["hurry"]);
    controller.report = { time: { left: 15, total: 15 } };
    run(0.5, [ASIDE]);
    expect(player.stopped).toEqual(["hurry"]);
  });

  it("doesn't hurry anyone while a win is showing", () => {
    const { controller, player, run } = playing();
    let left = 5;
    run(4, [ASIDE], () => {
      left -= FRAME;
      controller.report = { time: { left, total: 180 }, celebrating: true };
    });
    expect(player.names).toEqual([]);
  });

  it("calls people back, and carries on when they come", () => {
    const { player, run } = playing();
    run(GAME_EMPTY_SECONDS + 2, []);
    expect(player.names).toEqual(["comeBack"]);
    run(0.5, [ASIDE]);
    expect(player.names).toEqual(["comeBack", "carryOn"]);
    expect(player.stopped).toEqual(["comeBack"]);
  });

  it("doesn't carry on when nobody comes back", () => {
    const { controller, player, run } = playing();
    run(GAME_EMPTY_SECONDS + LEAVING_SECONDS + 1, []);
    expect(controller.shell.state).toBe("wrap_up");
    expect(player.names).toEqual(["comeBack", "wellDone"]);
  });

  it("adds the flourish only for today's top spot", () => {
    const { controller, player, run } = playing();
    controller.best.add("constellation", 3);
    controller.report = { score: { label: "Skies", value: 2 }, finished: true };
    run(0.2, [ASIDE]);
    expect(player.names).toEqual(["wellDone"]);

    const winner = playing();
    winner.controller.best.add("constellation", 3);
    winner.controller.report = { score: { label: "Skies", value: 4 }, finished: true };
    winner.run(0.2, [ASIDE]);
    expect(winner.player.names).toEqual(["wellDone", "topSpot"]);
  });

  it("is silent when the camera is lost and comes back", () => {
    const { controller, player, run } = playing();
    run(5, null);
    expect(controller.shell.state).toBe("camera_lost");
    run(2, [ASIDE]);
    expect(controller.shell.state).toBe("playing");
    expect(player.names).toEqual([]);
  });
});
