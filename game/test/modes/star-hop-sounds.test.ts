import { expect, it } from "vitest";
import type { FloorPoint } from "../../src/modes/api.ts";
import { CELEBRATION_SECONDS } from "../../src/modes/constellation/mode.ts";
import { NOTE_SECONDS, NOTES, SkySounds } from "../../src/modes/constellation/sounds.ts";
import { LIGHT_SECONDS, StarHopLogic } from "../../src/modes/star-hop/mode.ts";
import { INTRO_SOUNDS } from "../../src/sounds/picks.ts";
import { FakePlayer } from "../fakePlayer.ts";

const FLOOR = { width: 4, height: 3 };
const DT = 1 / 60;

function setup() {
  const logic = new StarHopLogic(() => 0.4);
  const player = new FakePlayer();
  const sounds = new SkySounds(player);
  const run = (seconds: number, people: readonly FloorPoint[]) => {
    for (let i = 0; i < Math.round(seconds / DT); i += 1) {
      logic.update(people, DT, FLOOR);
      sounds.update(logic, DT);
    }
  };
  run(DT, []);
  return { logic, player, run };
}

it("has the same intro as Constellation", () => {
  expect(INTRO_SOUNDS["star-hop"]).toBe(INTRO_SOUNDS["constellation"]);
});

it("rings a bell when a star lights, not when someone brushes past or comes back", () => {
  const { logic, player, run } = setup();
  expect(player.names).toEqual(["newStars"]);
  const star = [{ ...logic.stars[0]! }];
  run(LIGHT_SECONDS / 2, star);
  run(1, []);
  expect(player.count("starLit")).toBe(0);
  run(LIGHT_SECONDS + 0.1, star);
  run(5, []);
  run(1, star);
  expect(player.count("starLit")).toBe(1);
});

it("gives each star its bell, then the big sound, then new stars", () => {
  const { logic, player, run } = setup();
  const stars = logic.stars.map((star) => ({ ...star }));
  player.clear();
  for (const star of stars) run(LIGHT_SECONDS + 0.05, [star]);
  expect(player.names).toEqual([...stars.map(() => "starLit"), "complete"]);
  const bells = player.played.slice(0, -1).map(({ options }) => options.from);
  expect(bells).toEqual(stars.map((_, i) => (i % NOTES) * NOTE_SECONDS));
  player.clear();
  run(CELEBRATION_SECONDS + 0.1, []);
  expect(player.names).toEqual(["newStars"]);
});
