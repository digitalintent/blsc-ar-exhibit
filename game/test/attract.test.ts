import { describe, expect, it } from "vitest";
import { Attract, STEP_ON_SECONDS } from "../src/attract.ts";

/**
 * Steps an Attract through time at 60 frames a second. Time is fake: it's
 * just the number we pass in, so tests run instantly.
 */
class Clock {
  now = 0;
  readonly attract = new Attract();
  readonly actions: string[] = [];

  /** Run for `seconds` with `people` on the floor and vision live or not. */
  run(seconds: number, people: number, visionLive = true): this {
    const frames = Math.round(seconds * 60);
    for (let i = 0; i < frames; i += 1) {
      this.now += 1 / 60;
      const action = this.attract.update(people, visionLive, this.now);
      if (action !== "none") this.actions.push(action);
    }
    return this;
  }
}

/** A clock that's past startup: vision live, someone playing, attract hidden. */
function playing(): Clock {
  const clock = new Clock();
  clock.attract.setDelay(30);
  clock.run(1, 2);
  expect(clock.attract.showing).toBe(false);
  return clock;
}

describe("Attract", () => {
  it("shows at startup, waiting for the camera", () => {
    const attract = new Attract();
    expect(attract.showing).toBe(true);
    expect(attract.waitingForCamera).toBe(true);
  });

  it("goes away once someone has been on the floor for a moment", () => {
    const clock = new Clock();
    clock.run(0.2, 1);
    expect(clock.attract.showing).toBe(true); // not yet
    clock.run(STEP_ON_SECONDS, 1);
    expect(clock.attract.showing).toBe(false);
    expect(clock.attract.waitingForCamera).toBe(false);
  });

  it("shows after the timeout with nobody on the floor, not before", () => {
    const clock = playing();
    clock.run(29.5, 0);
    expect(clock.attract.showing).toBe(false);
    clock.run(0.6, 0);
    expect(clock.attract.showing).toBe(true);
    expect(clock.attract.waitingForCamera).toBe(false);
  });

  it("restarts the clock whenever someone is on the floor", () => {
    const clock = playing();
    clock.run(20, 0);
    clock.run(0.1, 1); // someone walks across
    clock.run(20, 0);
    expect(clock.attract.showing).toBe(false); // 20 s since they left, not 40
    clock.run(10.1, 0);
    expect(clock.attract.showing).toBe(true);
  });

  it("returns to play and asks for a fresh game when people step on", () => {
    const clock = playing();
    clock.run(31, 0);
    expect(clock.attract.showing).toBe(true);
    clock.run(1, 3);
    expect(clock.attract.showing).toBe(false);
    expect(clock.actions).toEqual(["restart_mode"]);
  });

  it("applies a timeout change straight away", () => {
    const clock = playing();
    clock.run(10, 0);
    clock.attract.setDelay(5); // already empty for 10 s
    clock.run(1 / 60, 0);
    expect(clock.attract.showing).toBe(true);

    clock.run(1, 1);
    clock.attract.setDelay(60);
    clock.run(40, 0);
    expect(clock.attract.showing).toBe(false);
    clock.run(20.1, 0);
    expect(clock.attract.showing).toBe(true);
  });

  it("ignores nonsense timeouts", () => {
    const clock = playing();
    clock.attract.setDelay(0);
    clock.attract.setDelay(Number.NaN);
    clock.run(29, 0);
    expect(clock.attract.showing).toBe(false);
  });

  it("shows straight away when vision disconnects, with people on the floor", () => {
    const clock = playing();
    clock.run(1 / 60, 2, false);
    expect(clock.attract.showing).toBe(true);
    expect(clock.attract.waitingForCamera).toBe(true);
  });

  it("carries on the same game when vision comes back with people", () => {
    const clock = playing();
    clock.run(5, 0, false);
    clock.run(1, 2);
    expect(clock.attract.showing).toBe(false);
    expect(clock.attract.waitingForCamera).toBe(false);
    expect(clock.actions).toEqual([]); // no restart after a camera dropout
  });

  it("stays on when vision comes back to an empty floor, and drops the camera note", () => {
    const clock = playing();
    clock.run(5, 0, false);
    clock.run(1, 0);
    expect(clock.attract.showing).toBe(true);
    expect(clock.attract.waitingForCamera).toBe(false);
  });

  it("asks for a fresh game if the floor stayed empty long after a camera dropout", () => {
    const clock = playing();
    clock.run(5, 0, false);
    clock.run(31, 0);
    clock.run(1, 1);
    expect(clock.actions).toEqual(["restart_mode"]);
  });

  it("doesn't flash when someone flickers at the edge of an empty floor", () => {
    const clock = playing();
    clock.run(31, 0);
    let changes = 0;
    let last = clock.attract.showing;
    // A detection that comes and goes every few frames for 10 s.
    for (let i = 0; i < 100; i += 1) {
      clock.run(0.05, 1).run(0.05, 0);
      if (clock.attract.showing !== last) changes += 1;
      last = clock.attract.showing;
    }
    expect(changes).toBe(0);
    expect(clock.attract.showing).toBe(true);
  });

  it("doesn't flash when people flicker during play", () => {
    const clock = playing();
    for (let i = 0; i < 100; i += 1) {
      clock.run(0.2, 1).run(0.2, 0);
      expect(clock.attract.showing).toBe(false);
    }
  });
});
