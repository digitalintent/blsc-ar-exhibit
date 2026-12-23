import { describe, expect, it } from "vitest";
import { footprintsAt, SIDE_LANE, STEP_SECONDS, TRAIL_SECONDS } from "../src/footprints.ts";

const TIMES = Array.from({ length: 400 }, (_, i) => i * 0.37);

describe("attract footprints", () => {
  it("gives the same picture for the same time", () => {
    expect(footprintsAt(12.3)).toEqual(footprintsAt(12.3));
  });

  it("stays in the side lanes, away from the logos and words", () => {
    for (const time of TIMES) {
      for (const { x } of footprintsAt(time)) {
        expect(Math.min(x, 1 - x)).toBeGreaterThan(0);
        expect(Math.min(x, 1 - x)).toBeLessThan(SIDE_LANE);
      }
    }
  });

  it("always has someone walking, with short trails", () => {
    const longest = 2 * Math.ceil(TRAIL_SECONDS / STEP_SECONDS);
    for (const time of TIMES) {
      const count = footprintsAt(time).length;
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(longest);
    }
  });

  it("puts each step clearly ahead of the last, toes first", () => {
    const steps = footprintsAt(6).filter((print) => print.x < 0.5);
    expect(steps.length).toBeGreaterThan(3);
    for (let i = 1; i < steps.length; i += 1) {
      const [before, after] = [steps[i - 1]!, steps[i]!];
      expect(after.left).not.toBe(before.left);
      expect(after.strength).toBeGreaterThan(before.strength);
      expect(before.y - after.y).toBeGreaterThan(0.05); // this walker goes up the screen
      expect(Math.sin(after.angle)).toBeLessThan(0);
    }
  });

  it("copes with odd times and shapes", () => {
    for (const print of [...footprintsAt(-5), ...footprintsAt(3, 0)]) {
      expect(Object.values(print).every((value) => !Number.isNaN(value))).toBe(true);
    }
  });
});
