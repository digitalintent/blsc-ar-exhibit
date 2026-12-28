import { expect, it } from "vitest";
import {
  CELEBRATION_SECONDS,
  ConstellationLogic,
  HOLD_SECONDS,
} from "../../src/modes/constellation/mode.ts";
import {
  SkySounds,
  NOTE_SECONDS,
  STAR_COOLDOWN_SECONDS,
} from "../../src/modes/constellation/sounds.ts";
import type { FloorPoint } from "../../src/modes/api.ts";
import { FakePlayer } from "../fakePlayer.ts";
import { crowd } from "../harness.ts";

const FLOOR = { width: 4, height: 3 };
const DT = 1 / 60;

/** Three people, and three stars none of them is standing on yet. */
function setup() {
  const logic = new ConstellationLogic(() => 0.4);
  const player = new FakePlayer();
  const sounds = new SkySounds(player);
  const run = (seconds: number, people: readonly FloorPoint[]) => {
    for (let i = 0; i < Math.round(seconds / DT); i += 1) {
      logic.update(people, DT, FLOOR);
      sounds.update(logic, DT);
    }
  };
  run(DT, crowd(3));
  expect(logic.stars).toHaveLength(3);
  const off = { x: -1, y: -1 };
  /** Everyone's place: on their star, or off the floor. */
  const on = (...stars: number[]) =>
    logic.stars.map((s, i) => (stars.includes(i) ? { ...s } : off));
  run(0.1, on());
  return { logic, player, run, on };
}

it("shimmers for new stars and gives each star its own bell", () => {
  const { player, run, on } = setup();
  expect(player.names[0]).toBe("newStars");
  player.clear();
  run(0.5, on(0));
  run(0.5, on(0, 1));
  expect(player.names).toEqual(["starLit", "starLit"]);
  expect(player.played.map(({ options }) => options.from)).toEqual([0, NOTE_SECONDS]);
});

it("doesn't stutter when someone wobbles on the edge of a star", () => {
  const { player, run, on } = setup();
  player.clear();
  for (let i = 0; i < 5; i += 1) {
    run(0.1, on(0));
    run(0.1, on());
  }
  expect(player.count("starLit")).toBe(1);
  run(STAR_COOLDOWN_SECONDS, on());
  run(0.1, on(0));
  expect(player.count("starLit")).toBe(2);
});

it("swells while every star is covered, and stops if someone steps off", () => {
  const { player, run, on } = setup();
  player.clear();
  run(HOLD_SECONDS / 2, on(0, 1, 2));
  expect(player.count("hold")).toBe(1);
  run(0.3, on(0, 1));
  expect(player.stopped).toEqual(["hold"]);
  expect(player.count("complete")).toBe(0);
});

it("plays the big sound once, then shimmers for the next stars", () => {
  const { logic, player, run, on } = setup();
  player.clear();
  run(HOLD_SECONDS + 0.1, on(0, 1, 2));
  expect(logic.phase).toBe("celebrating");
  expect(player.stopped).toEqual([]);
  // Wandering over the stars during the celebration is silent.
  run(CELEBRATION_SECONDS / 2, on());
  run(CELEBRATION_SECONDS / 4, on(0));
  expect(player.names).toEqual(["starLit", "starLit", "starLit", "hold", "complete"]);
  run(CELEBRATION_SECONDS / 2, on());
  expect(player.count("newStars")).toBe(1);
  expect(player.count("complete")).toBe(1);
});
