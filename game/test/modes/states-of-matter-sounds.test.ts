import { expect, it } from "vitest";
import type { FloorPoint } from "../../src/modes/api.ts";
import {
  HOLD_SECONDS,
  PAUSE_SECONDS,
  ROUND_SECONDS,
} from "../../src/modes/states-of-matter/challenge.ts";
import { StatesOfMatterLogic } from "../../src/modes/states-of-matter/mode.ts";
import { StatesOfMatterSounds } from "../../src/modes/states-of-matter/sounds.ts";
import { FakePlayer } from "../fakePlayer.ts";
import { cluster, crowd } from "../harness.ts";

const FLOOR = { width: 4, height: 3 };
const DT = 1 / 60;
const SPREAD = crowd(4);
const HUDDLED = cluster(4, { x: 2, y: 1.5 }, 0.25);

/** `random` 0 always asks for the first state it can: solid, for a group that's spread out. */
function setup() {
  const logic = new StatesOfMatterLogic({ random: () => 0, particleCount: 4 });
  const player = new FakePlayer();
  const sounds = new StatesOfMatterSounds(player);
  const run = (seconds: number, people: readonly FloorPoint[]) => {
    for (let i = 0; i < Math.round(seconds / DT); i += 1) {
      logic.update(people, DT, FLOOR);
      sounds.update(logic, DT);
    }
  };
  return { logic, player, run };
}

/** In the first round, asked to become a solid, with nothing remembered. */
function firstRound() {
  const game = setup();
  game.run(PAUSE_SECONDS + 1, SPREAD);
  expect(game.logic.challenge.target).toBe("solid");
  expect(game.player.count("newTarget")).toBe(1);
  game.player.clear();
  return game;
}

it("goes from the new state to holding it to the round being made", () => {
  const { logic, player, run } = firstRound();
  run(HOLD_SECONDS + 2, HUDDLED);
  expect(logic.challenge.results).toEqual([{ target: "solid", made: true }]);
  expect(player.names.slice(-3)).toEqual(["solid", "holding", "roundMade"]);
  expect(player.count("roundMade")).toBe(1);
  expect(player.stopped).toEqual([]);
});

it("is gentle when time runs out", () => {
  const { player, run } = firstRound();
  run(ROUND_SECONDS, SPREAD);
  expect(player.names).toEqual(["soClose"]);
});

it("is silent for one person waiting for a friend", () => {
  const { player, run } = setup();
  run(10, [{ x: 2, y: 1.5 }]);
  expect(player.names).toEqual([]);
});
