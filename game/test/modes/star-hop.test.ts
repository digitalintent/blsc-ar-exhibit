import { describe, expect, it } from "vitest";
import {
  CELEBRATION_SECONDS,
  EDGE_MARGIN,
  type RandomSource,
} from "../../src/modes/constellation/mode.ts";
import {
  FEWEST_STARS,
  GAME_SECONDS,
  LIGHT_SECONDS,
  MOST_STARS,
  placeWhole,
  STAR_RADIUS,
  STAR_SPACING,
  StarHopLogic,
} from "../../src/modes/star-hop/mode.ts";
import { crowd, ModeHarness, type FloorPoint, type FloorSize } from "../harness.ts";

const SMALL: FloorSize = { width: 2.2, height: 1.8 };
const LARGE: FloorSize = { width: 5, height: 4 };

/** A repeatable random source (mulberry32), so star positions are the same every run. */
function seeded(seed: number): RandomSource {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function start(floor: FloorSize = SMALL, seed = 1) {
  return new ModeHarness(new StarHopLogic(seeded(seed)), { floor }).step([]);
}

/** One person lights every star, standing on one at a time. */
function lightAll(harness: ModeHarness<StarHopLogic>): void {
  for (const { x, y } of harness.logic.stars) harness.run(LIGHT_SECONDS + 0.05, [{ x, y }]);
}

const distance = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.y - b.y);

describe("placing a whole constellation", () => {
  it.each([SMALL, { width: 4, height: 3 }, LARGE])(
    "fits a good number of stars, apart and inside, on $width × $height m",
    (floor) => {
      for (let seed = 1; seed <= 40; seed += 1) {
        const { stars, sky } = placeWhole(floor, seeded(seed));
        expect(sky!.part).toHaveLength(stars.length);
        expect(stars.length).toBeGreaterThanOrEqual(FEWEST_STARS);
        expect(stars.length).toBeLessThanOrEqual(MOST_STARS);
        stars.forEach((star, i) => {
          expect(star.x).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-9);
          expect(star.x).toBeLessThanOrEqual(floor.width - EDGE_MARGIN + 1e-9);
          expect(star.y).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-9);
          expect(star.y).toBeLessThanOrEqual(floor.height - EDGE_MARGIN + 1e-9);
          for (const other of stars.slice(i + 1)) {
            expect(distance(star, other)).toBeGreaterThanOrEqual(STAR_SPACING - 1e-9);
          }
        });
      }
    },
  );

  it("shows every star of some constellations, and part of the big ones", () => {
    const whole = Array.from({ length: 40 }, (_, seed) => {
      const { stars, sky } = placeWhole(LARGE, seeded(seed));
      return stars.length === sky!.constellation.stars.length;
    });
    expect(whole).toContain(true);
    expect(whole).toContain(false);
  });

  it("copes with a tiny or nonsense floor", () => {
    for (const floor of [
      { width: 0.5, height: 0.5 },
      { width: 0, height: 0 },
      { width: Number.NaN, height: 3 },
    ]) {
      expect(placeWhole(floor, seeded(1)).stars.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("can't have one person on two stars", () => {
    expect(STAR_SPACING).toBeGreaterThan(2 * STAR_RADIUS);
  });
});

describe("Star hop rules", () => {
  it("lets one person light a whole constellation, one star at a time", () => {
    const harness = start();
    const { logic } = harness;
    const [first, second] = logic.stars;
    harness.run(LIGHT_SECONDS + 0.05, [first!]);
    expect(logic.starsLit).toBe(1);
    harness.run(LIGHT_SECONDS + 0.05, [second!]);
    expect(logic.isLit(0)).toBe(true); // still, with nobody on it
    expect(logic.starsLit).toBe(2);
    expect(logic.phase).toBe("playing");

    lightAll(harness);
    expect(logic.phase).toBe("celebrating");
    expect(logic.completed).toBe(1);
    expect(logic.starsLit).toBe(logic.stars.length);
  });

  it("shows a different constellation next, unlit", () => {
    const harness = start();
    const { logic } = harness;
    const before = logic.sky!.constellation.id;
    lightAll(harness);
    harness.run(CELEBRATION_SECONDS + 0.1, []);
    expect(logic.phase).toBe("playing");
    expect(logic.sky!.constellation.id).not.toBe(before);
    expect(logic.stars.some((star) => star.lit)).toBe(false);
  });

  it("doesn't light a star someone only brushes past, or one they're next to", () => {
    const harness = start();
    const star = harness.logic.stars[0]!;
    harness.run(LIGHT_SECONDS - 0.1, [star]).run(1, []);
    harness.run(LIGHT_SECONDS - 0.1, [star]).run(1, []);
    expect(harness.logic.starsLit).toBe(0);
    const { x, y } = star;
    harness.run(0.2, [{ x: x + STAR_RADIUS + 0.01, y }]);
    expect(harness.logic.ringProgress(0)).toBe(0);
  });

  it("forgives the camera missing someone for a moment", () => {
    const harness = start();
    const star = harness.logic.stars[0]!;
    harness
      .run(LIGHT_SECONDS - 0.1, [star])
      .run(0.05, [])
      .run(0.2, [star]);
    expect(harness.logic.isLit(0)).toBe(true);
  });

  it("lets a group light several at once", () => {
    const harness = start();
    harness.run(LIGHT_SECONDS + 0.05, [...harness.logic.stars]);
    expect(harness.logic.phase).toBe("celebrating");
  });

  it("keeps the same stars when people come and go, and copes with a crowd", () => {
    const harness = start();
    const id = harness.logic.sky!.constellation.id;
    harness.run(10, []).run(0.2, crowd(12, SMALL)).run(10, []);
    expect(harness.logic.sky!.constellation.id).toBe(id);
  });

  it("starts afresh if staff change the floor size, keeping the score", () => {
    const harness = start(LARGE);
    harness.run(LIGHT_SECONDS + 0.05, [harness.logic.stars[0]!]);
    harness.floor = SMALL;
    harness.step([]);
    expect(harness.logic.starsLit).toBe(1);
    expect(harness.logic.stars.every((star) => star.x < SMALL.width && !star.lit)).toBe(true);
  });

  it("ends when time is up, after showing a celebration to its end", () => {
    const idle = start().run(GAME_SECONDS + 0.1, []);
    expect(idle.logic.finished).toBe(true);

    const late = start();
    late.run(GAME_SECONDS - LIGHT_SECONDS - 1, []);
    late.run(LIGHT_SECONDS + 0.05, [...late.logic.stars]);
    late.run(2, []);
    expect(late.logic.secondsLeft).toBe(0);
    expect(late.logic.finished).toBe(false);
    late.run(CELEBRATION_SECONDS, []);
    expect(late.logic.finished).toBe(true);
  });
});
