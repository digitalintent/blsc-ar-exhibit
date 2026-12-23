import { describe, expect, it } from "vitest";
import {
  CELEBRATION_SECONDS,
  ConstellationLogic,
  EDGE_MARGIN,
  GAME_SECONDS,
  HOLD_SECONDS,
  info,
  LARGEST_STAR_RADIUS,
  placeConstellation,
  placeStars,
  RECENT_CONSTELLATIONS,
  SMALLEST_STAR_RADIUS,
  STAR_SPACING,
  starRadiusFor,
  starsFor,
  TOO_FEW_PEOPLE_SECONDS,
  type RandomSource,
} from "../../src/modes/constellation/mode.ts";
import { finishSpotOn } from "../../src/shell/finish.ts";
import { cluster, crowd, ModeHarness, walk, type FloorPoint, type FloorSize } from "../harness.ts";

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

/** A harness whose constellation was made with `people` people on the floor. */
function startWith(people: readonly FloorPoint[], floor?: FloorSize, seed = 1) {
  const harness = new ModeHarness(new ConstellationLogic(seeded(seed)), { floor });
  harness.step(people);
  return harness;
}

/** One person standing on each star. */
function onEveryStar(logic: ConstellationLogic): FloorPoint[] {
  return logic.stars.map(({ x, y }) => ({ x, y }));
}

function distance(a: FloorPoint, b: FloorPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function expectSpacedAndInside(stars: readonly FloorPoint[], floor: FloorSize): void {
  for (const star of stars) {
    expect(star.x).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-9);
    expect(star.x).toBeLessThanOrEqual(floor.width - EDGE_MARGIN + 1e-9);
    expect(star.y).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-9);
    expect(star.y).toBeLessThanOrEqual(floor.height - EDGE_MARGIN + 1e-9);
  }
  for (let i = 0; i < stars.length; i++) {
    for (let j = i + 1; j < stars.length; j++) {
      expect(distance(stars[i]!, stars[j]!)).toBeGreaterThanOrEqual(STAR_SPACING);
    }
  }
}

describe("Constellation mode", () => {
  it("is the cooperative mode called constellation", () => {
    expect(info).toMatchObject({ id: "constellation", category: "cooperative" });
  });
});

describe("star placement", () => {
  it("gives about one star per person, and at least one", () => {
    expect(starsFor(0)).toBe(1);
    expect(starsFor(1)).toBe(1);
    expect(starsFor(5)).toBe(5);
    expect(starsFor(50)).toBe(50);
  });

  it("keeps stars apart and away from the edges", () => {
    const floor = { width: 4, height: 3 };
    for (let seed = 1; seed <= 20; seed++) {
      for (let count = 1; count <= 8; count++) {
        const stars = placeStars(count, floor, seeded(seed));
        expect(stars).toHaveLength(count);
        expectSpacedAndInside(stars, floor);
      }
    }
  });

  it("is the same every time with the same random source", () => {
    const floor = { width: 4, height: 3 };
    expect(placeStars(6, floor, seeded(42))).toEqual(placeStars(6, floor, seeded(42)));
    expect(placeStars(6, floor, seeded(42))).not.toEqual(placeStars(6, floor, seeded(43)));
  });

  it("fits fewer stars on a floor too small for them all, but always at least one", () => {
    const small = placeStars(8, { width: 1.5, height: 1.5 }, seeded(3));
    expect(small.length).toBeGreaterThanOrEqual(1);
    expect(small.length).toBeLessThan(8);
    expectSpacedAndInside(small, { width: 1.5, height: 1.5 });

    // Narrower than two margins: the star goes in the middle.
    expect(placeStars(1, { width: 0.3, height: 0.3 }, seeded(3))).toEqual([{ x: 0.15, y: 0.15 }]);
  });

  it("copes with a nonsense floor size without crashing", () => {
    for (const floor of [
      { width: 0, height: 0 },
      { width: -2, height: 3 },
      { width: Number.NaN, height: 3 },
    ]) {
      const stars = placeStars(4, floor, seeded(1));
      expect(stars.length).toBeGreaterThanOrEqual(1);
      for (const star of stars) {
        expect(Number.isFinite(star.x)).toBe(true);
        expect(Number.isFinite(star.y)).toBe(true);
      }
    }
  });

  it("makes a constellation sized for the people on the floor", () => {
    expect(startWith([]).logic.stars).toHaveLength(1);
    expect(startWith(crowd(1)).logic.stars).toHaveLength(1);
    expect(startWith(crowd(5)).logic.stars).toHaveLength(5);
    // A floor big enough to fit the largest constellations.
    const big = { width: 6, height: 4.5 };
    expect(startWith(crowd(10, big), big).logic.stars).toHaveLength(10);
    expect(startWith(crowd(15, big), big).logic.stars).toHaveLength(15);
  });

  it("gives a crowd as many stars as fit, and more on a bigger floor", () => {
    const starsOn = (floor: FloorSize) => {
      const { stars } = startWith(crowd(50, floor), floor).logic;
      expectSpacedAndInside(stars, floor);
      return stars.length;
    };
    const small = starsOn({ width: 2.2, height: 1.8 });
    const large = starsOn({ width: 4, height: 4 });
    expect(small).toBeGreaterThanOrEqual(6);
    expect(large).toBeGreaterThan(small);
    expect(large).toBeLessThan(50);
  });
});

describe("completing a constellation", () => {
  it("completes when every star is covered for long enough", () => {
    const harness = startWith(crowd(4));
    const people = onEveryStar(harness.logic);
    harness.run(HOLD_SECONDS - 0.1, people);
    expect(harness.logic.completed).toBe(0);
    expect(harness.logic.holdProgress).toBeGreaterThan(0.5);
    harness.run(0.2, people);
    expect(harness.logic.completed).toBe(1);
    expect(harness.logic.phase).toBe("celebrating");
  });

  it("counts someone a little off the centre of a star", () => {
    const harness = startWith([{ x: 2, y: 1.5 }]);
    const star = harness.logic.stars[0]!;
    harness.run(1, [{ x: star.x + LARGEST_STAR_RADIUS * 0.9, y: star.y }]);
    expect(harness.logic.completed).toBe(1);
  });

  it("does not complete when only some stars are covered", () => {
    const harness = startWith(crowd(4));
    harness.run(3, onEveryStar(harness.logic).slice(0, 3));
    expect(harness.logic.completed).toBe(0);
    expect(harness.logic.coveredCount).toBe(3);
    expect(harness.logic.holdProgress).toBe(0);
  });

  it("does not complete when someone just walks across a star", () => {
    const harness = startWith([]);
    const star = harness.logic.stars[0]!;
    // Walking at about 1.3 m/s, straight over the middle of the star.
    const across = walk({ x: star.x - 1.3, y: star.y }, { x: star.x + 1.3, y: star.y }, 2);
    harness.run(2, (t) => [across(t)]);
    expect(harness.logic.completed).toBe(0);
  });

  it("starts the hold again when someone steps off mid-hold", () => {
    const harness = startWith(crowd(3));
    const people = onEveryStar(harness.logic);
    harness.run(HOLD_SECONDS * 0.7, people);
    harness.step(people.slice(1)); // one leaves for a moment
    expect(harness.logic.holdSeconds).toBe(0);
    harness.run(HOLD_SECONDS * 0.7, people);
    expect(harness.logic.completed).toBe(0);
    harness.run(HOLD_SECONDS * 0.4, people);
    expect(harness.logic.completed).toBe(1);
  });

  it("celebrates, then shows a new constellation sized for the people now", () => {
    const harness = startWith(crowd(2));
    harness.run(1, onEveryStar(harness.logic));
    expect(harness.logic.phase).toBe("celebrating");
    const oldStars = harness.logic.stars.map(({ x, y }) => ({ x, y }));

    // Three more people join during the celebration.
    harness.run(CELEBRATION_SECONDS + 0.1, crowd(5));
    expect(harness.logic.phase).toBe("playing");
    expect(harness.logic.stars).toHaveLength(5);
    expect(harness.logic.stars.map(({ x, y }) => ({ x, y }))).not.toEqual(oldStars);
    expect(harness.logic.completed).toBe(1);

    // Staying on the old spots through the celebration doesn't count twice.
    harness.run(1, onEveryStar(harness.logic));
    expect(harness.logic.completed).toBe(2);
  });

  it("keeps a count across many constellations", () => {
    const harness = startWith(crowd(3));
    for (let round = 0; round < 5; round++) {
      harness.run(1, onEveryStar(harness.logic));
      harness.run(CELEBRATION_SECONDS + 0.1, crowd(3));
    }
    expect(harness.logic.completed).toBe(5);
  });
});

describe("stars getting smaller", () => {
  /** Complete `rounds` constellations with one person, ending on a fresh one. */
  function afterRounds(rounds: number) {
    const harness = startWith(crowd(1));
    for (let round = 0; round < rounds; round++) {
      harness.run(HOLD_SECONDS + 0.1, onEveryStar(harness.logic));
      harness.run(CELEBRATION_SECONDS, []);
    }
    expect(harness.logic.completed).toBe(rounds);
    expect(harness.logic.phase).toBe("playing");
    return harness;
  }

  it("starts at the largest size and shrinks to the smallest, never further", () => {
    expect(starRadiusFor(0)).toBe(LARGEST_STAR_RADIUS);
    for (let completed = 1; completed <= 50; completed++) {
      expect(starRadiusFor(completed)).toBeLessThanOrEqual(starRadiusFor(completed - 1));
    }
    expect(starRadiusFor(50)).toBe(SMALLEST_STAR_RADIUS);
  });

  it("never lets one person cover two stars", () => {
    expect(STAR_SPACING).toBeGreaterThan(2 * LARGEST_STAR_RADIUS);
  });

  it("needs people to stand more exactly in later rounds", () => {
    const offset = LARGEST_STAR_RADIUS * 0.9;
    const nearby = (logic: ConstellationLogic) =>
      logic.stars.map(({ x, y }) => ({ x: x + offset, y }));

    const first = startWith(crowd(1));
    first.run(HOLD_SECONDS + 0.1, nearby(first.logic));
    expect(first.logic.completed).toBe(1);

    const later = afterRounds(5);
    later.run(HOLD_SECONDS + 0.1, nearby(later.logic));
    expect(later.logic.completed).toBe(5);
    later.run(HOLD_SECONDS + 0.1, onEveryStar(later.logic));
    expect(later.logic.completed).toBe(6);
  });

  it("keeps the same size until the next constellation appears", () => {
    const harness = startWith(crowd(1));
    harness.run(HOLD_SECONDS + 0.1, onEveryStar(harness.logic));
    expect(harness.logic.phase).toBe("celebrating");
    expect(harness.logic.starRadius).toBe(LARGEST_STAR_RADIUS);
    harness.run(CELEBRATION_SECONDS, []);
    expect(harness.logic.starRadius).toBe(starRadiusFor(1));
  });
});

describe("variety", () => {
  it("doesn't repeat any of the last few constellations, whatever the group size", () => {
    for (const people of [1, 2, 4, 8]) {
      const harness = startWith(crowd(people));
      const played = [harness.logic.sky!.constellation.id];
      for (let round = 0; round < 12; round++) {
        harness.run(HOLD_SECONDS + 0.1, onEveryStar(harness.logic));
        harness.run(CELEBRATION_SECONDS, crowd(people));
        const id = harness.logic.sky!.constellation.id;
        expect(played.slice(-RECENT_CONSTELLATIONS)).not.toContain(id);
        played.push(id);
      }
    }
  });

  it("gives eight people eight stars, even on the small proof-of-concept floor", () => {
    const floor = { width: 2.2, height: 1.8 };
    for (let seed = 1; seed <= 20; seed++) {
      const { stars } = startWith(crowd(8, floor), floor, seed).logic;
      expect(stars).toHaveLength(8);
      expectSpacedAndInside(stars, floor);
    }
  });
});

describe("people coming and going", () => {
  it("waits calmly on an empty floor", () => {
    const harness = startWith([]);
    const stars = harness.logic.stars.map(({ x, y }) => ({ x, y }));
    harness.run(60, []);
    expect(harness.logic.completed).toBe(0);
    expect(harness.logic.phase).toBe("playing");
    expect(harness.logic.stars.map(({ x, y }) => ({ x, y }))).toEqual(stars);
  });

  it("keeps the stars when more people join mid-round", () => {
    const harness = startWith(crowd(2));
    const stars = harness.logic.stars.map(({ x, y }) => ({ x, y }));
    // All eight crowd onto one star, so the round can't be won meanwhile.
    harness.run(10, cluster(8, stars[0]!, 0.1));
    expect(harness.logic.stars.map(({ x, y }) => ({ x, y }))).toEqual(stars);
  });

  it("swaps in a smaller constellation when people leave and can't cover every star", () => {
    const harness = startWith(crowd(5));
    expect(harness.logic.stars).toHaveLength(5);

    // Three leave for a moment and come back: nothing changes.
    harness.run(TOO_FEW_PEOPLE_SECONDS / 2, crowd(2));
    harness.run(1, crowd(5));
    expect(harness.logic.stars).toHaveLength(5);

    // Three leave for good.
    harness.run(TOO_FEW_PEOPLE_SECONDS + 2, crowd(2));
    expect(harness.logic.stars).toHaveLength(2);
    expect(harness.logic.completed).toBe(0);
  });

  it("goes back to one star once everyone has left", () => {
    const harness = startWith(crowd(6));
    harness.run(TOO_FEW_PEOPLE_SECONDS + 2, []);
    expect(harness.logic.stars).toHaveLength(1);
  });

  it("isn't fooled by people flickering in and out", () => {
    const harness = startWith(crowd(4));
    const people = onEveryStar(harness.logic);
    // Someone keeps vanishing every few frames (a detector blink).
    harness.run(3, (t) => (Math.floor(t * 60) % 20 === 0 ? people.slice(1) : people));
    expect(harness.logic.completed).toBe(0);
    expect(harness.logic.stars).toHaveLength(4);
    // Then everyone stands still and is seen.
    harness.run(1, people);
    expect(harness.logic.completed).toBe(1);
  });

  it("doesn't need a different person on each star: a crowd covering them all works", () => {
    const harness = startWith(crowd(3));
    const people = [...onEveryStar(harness.logic), ...crowd(20, harness.floor)];
    harness.run(1, people);
    expect(harness.logic.completed).toBe(1);
  });

  it("handles 0, 1, 10 and 50 people coming and going without errors", () => {
    const harness = startWith([]);
    expect(() =>
      harness
        .run(2, crowd(1, harness.floor))
        .run(2, crowd(10, harness.floor))
        .run(2, crowd(50, harness.floor))
        .run(2, (t) => crowd(Math.floor(t * 25), harness.floor))
        .run(2, []),
    ).not.toThrow();
    for (const star of harness.logic.stars) {
      expect(Number.isFinite(star.x)).toBe(true);
    }
  });
});

describe("floor size changes", () => {
  it("places a fresh constellation inside the new floor, without counting it", () => {
    const harness = startWith(crowd(4), { width: 6, height: 5 });
    harness.run(HOLD_SECONDS / 2, onEveryStar(harness.logic));

    harness.floor = { width: 3, height: 2.5 };
    harness.step(crowd(4, harness.floor));
    expect(harness.logic.completed).toBe(0);
    expect(harness.logic.holdSeconds).toBe(0);
    expectSpacedAndInside(harness.logic.stars, harness.floor);

    harness.run(1, onEveryStar(harness.logic));
    expect(harness.logic.completed).toBe(1);
  });

  it("survives silly floor sizes and frame times", () => {
    const logic = new ConstellationLogic(seeded(9));
    expect(() => {
      logic.update(crowd(3), 1 / 60, { width: 0, height: 0 });
      logic.update(crowd(3), Number.NaN, { width: Number.NaN, height: 2 });
      logic.update([], -1, { width: 4, height: 3 });
      logic.update(crowd(3), 1 / 60, { width: 100, height: 100 });
    }).not.toThrow();
    expect(logic.stars.length).toBeGreaterThanOrEqual(1);
  });
});

describe("the time limit (SPEC.md M-2)", () => {
  it("ends after the playing time, whatever the score", () => {
    const harness = new ModeHarness(new ConstellationLogic(seeded(1)));
    harness.run(GAME_SECONDS - 1, []);
    expect(harness.logic.finished).toBe(false);
    harness.run(1.1, []);
    expect(harness.logic.finished).toBe(true);
  });

  it("stops the clock during a celebration", () => {
    const harness = new ModeHarness(new ConstellationLogic(seeded(1)));
    harness.step([]);
    const onStars = harness.logic.stars.map(({ x, y }) => ({ x, y }));
    harness.run(HOLD_SECONDS + 0.1, onStars);
    expect(harness.logic.phase).toBe("celebrating");
    const before = harness.logic.secondsLeft;
    harness.run(CELEBRATION_SECONDS / 2, []);
    expect(harness.logic.secondsLeft).toBe(before);
  });
});

describe("the finish spot (SPEC.md M-2)", () => {
  const floors: FloorSize[] = [
    { width: 2.2, height: 1.8 },
    { width: 4, height: 3 },
  ];

  it.each(floors)("never has a star in reach on $width × $height m", (floor) => {
    const spot = finishSpotOn(floor);
    for (let people = 1; people <= 8; people += 1) {
      for (let seed = 0; seed < 25; seed += 1) {
        for (const star of placeConstellation(people, floor, seeded(seed), [], spot).stars) {
          const gap = Math.hypot(star.x - spot.x, star.y - spot.y);
          expect(gap).toBeGreaterThan(spot.radius + LARGEST_STAR_RADIUS);
        }
      }
    }
  });

  it("moves on if staff turn it on over a star", () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const harness = new ModeHarness(new ConstellationLogic(seeded(seed)), { floor: floors[0]! });
      const group = crowd(6, floors[0]);
      harness.run(1, group);
      harness.finishSpot = finishSpotOn(floors[0]!);
      harness.step(group);
      for (const star of harness.logic.stars) {
        const gap = Math.hypot(star.x - harness.finishSpot.x, star.y - harness.finishSpot.y);
        expect(gap).toBeGreaterThan(harness.finishSpot.radius + LARGEST_STAR_RADIUS);
      }
    }
  });

  it("still finds a star on a floor too small to avoid it", () => {
    const floor = { width: 0.5, height: 0.5 };
    expect(placeStars(1, floor, seeded(1), finishSpotOn(floor))).toHaveLength(1);
  });
});
