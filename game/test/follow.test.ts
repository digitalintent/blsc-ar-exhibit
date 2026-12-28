import { expect, it } from "vitest";
import { FollowingSound } from "../src/sounds/follow.ts";
import { FakePlayer } from "./fakePlayer.ts";

const DT = 0.05;

/** A two second sound, and a way to move what it follows from one place to another. */
function setup() {
  const player = new FakePlayer();
  const sound = new FollowingSound(player, "filling", 2);
  const move = (from: number, to: number) => {
    const frames = Math.round(Math.abs(to - from) / DT);
    for (let i = 1; i <= frames; i += 1) sound.update(from + ((to - from) * i) / frames, DT);
  };
  return { player, sound, move };
}

it("plays once and rings out when it fills", () => {
  const { player, sound, move } = setup();
  move(0, 2);
  for (let i = 0; i < 20; i += 1) sound.update(2, DT);
  sound.update(0, DT);
  expect(player.names).toEqual(["filling"]);
  expect(player.stopped).toEqual([]);
});

it("stops when it drains, and carries on from the same place", () => {
  const { player, move } = setup();
  move(0, 1.5);
  move(1.5, 1);
  expect(player.stopped).toEqual(["filling"]);
  move(1, 2);
  expect(player.count("filling")).toBe(2);
  expect(player.played[1]!.options.from).toBeCloseTo(1);
});

it("plays on through a missed frame or two", () => {
  const { player, move } = setup();
  move(0, 1);
  move(1, 0.9);
  move(0.9, 2);
  expect(player.names).toEqual(["filling"]);
  expect(player.stopped).toEqual([]);
});

it("stops at once when it starts again from nothing", () => {
  const { player, sound, move } = setup();
  move(0, 1);
  sound.update(0, DT);
  expect(player.stopped).toEqual(["filling"]);
});
