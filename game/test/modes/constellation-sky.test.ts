import { describe, expect, it } from "vitest";
import {
  EDGE_MARGIN,
  MAX_NUDGE,
  nudgeApart,
  placeConstellation,
  STAR_SPACING,
  type RandomSource,
} from "../../src/modes/constellation/mode.ts";
import {
  chartCentre,
  chartOf,
  chartToFloor,
  CONSTELLATIONS,
  connectedPart,
  toChart,
  WHOLE_VIEW_BOX,
  wholeView,
  type Constellation,
} from "../../src/modes/constellation/sky.ts";

/** A repeatable random source (mulberry32). */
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

function find(id: string): Constellation {
  const constellation = CONSTELLATIONS.find((c) => c.id === id);
  if (!constellation) throw new Error(`No ${id}`);
  return constellation;
}

const FLOOR = { width: 4, height: 3 };
/** A big group, which should still get a star each on `FLOOR`. */
const BIG_GROUP = 10;

describe("sky data", () => {
  it("has well-formed constellations", () => {
    expect(CONSTELLATIONS.length).toBeGreaterThanOrEqual(20);
    for (const c of CONSTELLATIONS) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.meaning.length).toBeGreaterThan(0);
      expect(c.stars.length).toBeGreaterThanOrEqual(3);
      for (const [ra, dec, magnitude] of [...c.stars, ...c.field]) {
        expect(Math.abs(ra)).toBeLessThanOrEqual(360);
        expect(Math.abs(dec)).toBeLessThanOrEqual(90);
        expect(Number.isFinite(magnitude)).toBe(true);
      }
      for (const [a, b] of c.lines) {
        expect(c.stars[a]).toBeDefined();
        expect(c.stars[b]).toBeDefined();
        expect(a).not.toBe(b);
      }
    }
  });

  it("joins every star of a constellation into one figure", () => {
    for (const c of CONSTELLATIONS) {
      expect(connectedPart(c, c.stars.length, seeded(1)), c.id).toHaveLength(c.stars.length);
    }
  });

  it("can give the largest group a whole or partial constellation", () => {
    expect(CONSTELLATIONS.filter((c) => c.stars.length >= BIG_GROUP).length).toBeGreaterThan(5);
  });
});

describe("sky chart", () => {
  it("puts the centre in the middle, north up and east to the left", () => {
    const centre = { ra: 100, dec: 20 };
    expect(toChart([100, 20, 1], centre).x).toBeCloseTo(0);
    expect(toChart([100, 20, 1], centre).y).toBeCloseTo(0);
    expect(toChart([100, 30, 1], centre).y).toBeLessThan(0); // north is up
    expect(toChart([110, 20, 1], centre).x).toBeLessThan(0); // east is left
  });

  it("draws Orion the right way up: Betelgeuse above and left of Rigel", () => {
    const orion = find("Ori");
    const centre = chartCentre(orion);
    const betelgeuse = toChart([88.79, 7.41, 0.5], centre);
    const rigel = toChart([78.63, -8.2, 0.1], centre);
    expect(betelgeuse.y).toBeLessThan(rigel.y);
    expect(betelgeuse.x).toBeLessThan(rigel.x);
  });

  it("fits a whole constellation above the space for its name", () => {
    const box = WHOLE_VIEW_BOX;
    for (const c of CONSTELLATIONS) {
      const view = wholeView(c, FLOOR);
      for (const point of chartOf(c).map((p) => chartToFloor(p, view))) {
        expect(point.x).toBeGreaterThanOrEqual(FLOOR.width * box.left - 1e-9);
        expect(point.x).toBeLessThanOrEqual(FLOOR.width * (box.left + box.width) + 1e-9);
        expect(point.y).toBeGreaterThanOrEqual(FLOOR.height * box.top - 1e-9);
        expect(point.y).toBeLessThanOrEqual(FLOOR.height * (box.top + box.height) + 1e-9);
      }
    }
  });
});

describe("connected parts", () => {
  it("grows a piece of the figure where every star is joined to an earlier one", () => {
    for (const c of CONSTELLATIONS) {
      for (let seed = 1; seed <= 5; seed++) {
        const part = connectedPart(c, Math.min(5, c.stars.length), seeded(seed));
        expect(new Set(part).size).toBe(part.length);
        part.slice(1).forEach((star, k) => {
          const earlier = part.slice(0, k + 1);
          const joined = c.lines.some(
            ([a, b]) => (a === star && earlier.includes(b)) || (b === star && earlier.includes(a)),
          );
          expect(joined).toBe(true);
        });
      }
    }
  });
});

describe("placing a real constellation", () => {
  it("lays out a real piece of sky, spaced apart and inside the edges, for every group size", () => {
    let full = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (let count = 1; count <= BIG_GROUP; count++) {
        const placement = placeConstellation(count, FLOOR, seeded(seed));
        expect(placement.stars.length).toBeGreaterThanOrEqual(1);
        expect(placement.stars.length).toBeLessThanOrEqual(count);
        if (placement.stars.length === count) full += 1;
        const n = placement.stars.length;
        for (const star of placement.stars) {
          expect(star.x).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-9);
          expect(star.x).toBeLessThanOrEqual(FLOOR.width - EDGE_MARGIN + 1e-9);
          expect(star.y).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-9);
          expect(star.y).toBeLessThanOrEqual(FLOOR.height - EDGE_MARGIN + 1e-9);
        }
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const a = placement.stars[i]!;
            const b = placement.stars[j]!;
            expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(STAR_SPACING - 1e-9);
          }
        }
        // Always a real constellation, so there's always a name to show.
        expect(placement.sky).not.toBeNull();
        {
          const { constellation, part, view } = placement.sky!;
          const chart = chartOf(constellation);
          // The stars on the floor are the real stars, scaled up, nudged
          // apart a little at most.
          part.forEach((index, i) => {
            const real = chartToFloor(chart[index]!, view);
            const star = placement.stars[i]!;
            expect(Math.hypot(star.x - real.x, star.y - real.y)).toBeLessThanOrEqual(
              MAX_NUDGE + 1e-9,
            );
          });
          // Every line drawn is one of the constellation's own lines.
          for (const [i, j] of placement.lines) {
            const a = part[i]!;
            const b = part[j]!;
            expect(
              constellation.lines.some(([x, y]) => (x === a && y === b) || (x === b && y === a)),
            ).toBe(true);
          }
        }
      }
    }
    // A normal floor nearly always gets one star per person.
    expect(full).toBeGreaterThanOrEqual(0.9 * 20 * BIG_GROUP);
  });

  it("nudges stars that are too close apart, but not far", () => {
    const box = { left: 0, top: 0, width: 4, height: 3 };
    const nudged = nudgeApart(
      [
        { x: 1, y: 1 },
        { x: 1.4, y: 1 },
      ],
      box,
    );
    expect(nudged).not.toBeNull();
    expect(
      Math.hypot(nudged![0]!.x - nudged![1]!.x, nudged![0]!.y - nudged![1]!.y),
    ).toBeGreaterThanOrEqual(STAR_SPACING);
    // Stars on top of each other would have to move too far.
    expect(
      nudgeApart(
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
        box,
      ),
    ).toBeNull();
  });

  it("is the same every time with the same random source", () => {
    expect(placeConstellation(5, FLOOR, seeded(7))).toEqual(
      placeConstellation(5, FLOOR, seeded(7)),
    );
  });

  it("doesn't pick the constellation just played", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const first = placeConstellation(4, FLOOR, seeded(seed));
      const id = first.sky!.constellation.id;
      expect(placeConstellation(4, FLOOR, seeded(seed), [id]).sky?.constellation.id).not.toBe(id);
    }
  });

  it("uses fewer stars of a real constellation when the floor is too small for one each", () => {
    const tiny = { width: 1.5, height: 1.5 };
    const placement = placeConstellation(8, tiny, seeded(3));
    expect(placement.sky).not.toBeNull();
    expect(placement.stars.length).toBeGreaterThanOrEqual(1);
    expect(placement.stars.length).toBeLessThan(8);
  });

  it("gives a big group all of a large constellation on a big enough floor", () => {
    const big = { width: 6, height: 4.5 };
    for (let seed = 1; seed <= 10; seed++) {
      expect(placeConstellation(15, big, seeded(seed)).stars).toHaveLength(15);
    }
  });

  it("copes with a nonsense floor size", () => {
    for (const floor of [
      { width: 0, height: 0 },
      { width: Number.NaN, height: 3 },
    ]) {
      const placement = placeConstellation(3, floor, seeded(1));
      expect(placement.stars.length).toBeGreaterThanOrEqual(1);
      for (const star of placement.stars) {
        expect(Number.isFinite(star.x) && Number.isFinite(star.y)).toBe(true);
      }
    }
  });
});
