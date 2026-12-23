import { describe, expect, it } from "vitest";
import {
  GAS_ABOVE_M,
  linesFor,
  hexLattice,
  GAS_SPEED,
  GATHER_SPEED,
  HUDDLE_SECONDS,
  HYSTERESIS_M,
  info,
  LATTICE_GAP_M,
  type MatterState,
  MIN_STATE_S,
  PARTICLE_COUNT,
  MIN_LIQUID_BAND_M,
  CLOSEST_SOLID_LINE_M,
  ESCAPE_M,
  SOLID_BELOW_M,
  StatesOfMatterLogic,
  stateWithHysteresis,
  typicalGap,
} from "../../src/modes/states-of-matter/mode.ts";
import { cluster, crowd, type FloorPoint, type FloorSize, ModeHarness, walk } from "../harness.ts";

/** A small seeded random number generator (mulberry32), so particle runs repeat exactly. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function newHarness(floor: FloorSize = { width: 4, height: 3 }) {
  return new ModeHarness(new StatesOfMatterLogic({ random: seeded(1) }), { floor });
}

/** `count` people on an even grid `spacing` metres apart, centred on `centre`. */
function grid(count: number, spacing: number, centre: FloorPoint): FloorPoint[] {
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const area = { width: columns * spacing, height: rows * spacing };
  return crowd(count, area).map((p) => ({
    x: p.x + centre.x - area.width / 2,
    y: p.y + centre.y - area.height / 2,
  }));
}

/** Run and record every state seen, one per frame. */
function statesDuring(
  harness: ModeHarness<StatesOfMatterLogic>,
  seconds: number,
  people: (t: number) => readonly FloorPoint[],
): MatterState[] {
  const seen: MatterState[] = [];
  const frames = Math.round(seconds * harness.fps);
  for (let frame = 0; frame < frames; frame++) {
    harness.step(people(frame / harness.fps));
    seen.push(harness.logic.state);
  }
  return seen;
}

function changesIn(states: readonly MatterState[]): number {
  return states.filter((state, i) => i > 0 && state !== states[i - 1]).length;
}

function expectParticlesSane(logic: StatesOfMatterLogic, floor: FloorSize): void {
  for (const p of logic.particles) {
    for (const value of [p.x, p.y, p.vx, p.vy]) expect(Number.isFinite(value)).toBe(true);
    const past = p.escapes ? 2 * ESCAPE_M : 0;
    expect(p.x).toBeGreaterThanOrEqual(-past);
    expect(p.x).toBeLessThanOrEqual(floor.width + past);
    expect(p.y).toBeGreaterThanOrEqual(-past);
    expect(p.y).toBeLessThanOrEqual(floor.height + past);
  }
}

const middleOf = (floor: FloorSize): FloorPoint => ({ x: floor.width / 2, y: floor.height / 2 });

describe("States of matter mode", () => {
  it("is the cooperative mode called states-of-matter", () => {
    expect(info).toMatchObject({ id: "states-of-matter", category: "cooperative" });
  });

  describe("measuring how close people are", () => {
    it("uses the median gap to each person's nearest neighbour", () => {
      expect(
        typicalGap([
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ]),
      ).toBeCloseTo(1);
      expect(typicalGap(grid(9, 0.5, { x: 2, y: 1.5 }))).toBeCloseTo(0.5);
    });

    it("ignores one person standing off on their own", () => {
      const huddle = [...cluster(8, { x: 1, y: 1 }, 0.3), { x: 3.8, y: 2.8 }];
      expect(typicalGap(huddle)).toBeLessThan(0.3);
    });

    it("brings both lines closer on a crowded floor, but leaves room for a liquid", () => {
      const roomy = linesFor(2, { width: 20, height: 15 });
      expect(roomy).toEqual({ solid: SOLID_BELOW_M, gas: GAS_ABOVE_M, hysteresis: HYSTERESIS_M });
      const busy = linesFor(10, { width: 4, height: 3 });
      expect(busy.gas).toBeLessThan(GAS_ABOVE_M);
      const packed = linesFor(500, { width: 4, height: 3 });
      expect(packed.solid).toBe(CLOSEST_SOLID_LINE_M);
      expect(packed.gas).toBeCloseTo(CLOSEST_SOLID_LINE_M + MIN_LIQUID_BAND_M);
    });

    it("needs a clear move past a line to change state (hysteresis)", () => {
      const just = HYSTERESIS_M / 2;
      expect(stateWithHysteresis("liquid", SOLID_BELOW_M - just, SOLID_BELOW_M, 1.5)).toBe(
        "liquid",
      );
      expect(stateWithHysteresis("solid", SOLID_BELOW_M + just, SOLID_BELOW_M, 1.5)).toBe("solid");
      expect(
        stateWithHysteresis("liquid", SOLID_BELOW_M - 2 * HYSTERESIS_M, SOLID_BELOW_M, 1.5),
      ).toBe("solid");
      expect(stateWithHysteresis("gas", 1.5 - just, SOLID_BELOW_M, 1.5)).toBe("gas");
      expect(stateWithHysteresis("liquid", 1.5 + just, SOLID_BELOW_M, 1.5)).toBe("liquid");
      expect(stateWithHysteresis("solid", 3, SOLID_BELOW_M, 1.5)).toBe("gas");
    });
  });

  describe("the state of the group", () => {
    it("starts as a calm, empty gas", () => {
      const harness = newHarness().run(1, []);
      expect(harness.logic).toMatchObject({ state: "gas", presence: "empty" });
    });

    it("is a gas when spread out, a liquid when loosely grouped, a solid when huddled", () => {
      const harness = newHarness();
      const centre = middleOf(harness.floor);
      harness.run(4, cluster(10, centre, 0.5));
      expect(harness.logic.state).toBe("solid");
      harness.run(4, grid(10, 0.75, centre));
      expect(harness.logic.state).toBe("liquid");
      harness.run(4, crowd(10, harness.floor));
      expect(harness.logic.state).toBe("gas");
      harness.run(4, grid(10, 0.75, centre));
      expect(harness.logic.state).toBe("liquid");
      harness.run(4, cluster(10, centre, 0.5));
      expect(harness.logic.state).toBe("solid");
      expect(harness.logic.presence).toBe("group");
    });

    it("works for 2 people", () => {
      const harness = newHarness();
      const two = (gap: number) => [
        { x: 2 - gap / 2, y: 1.5 },
        { x: 2 + gap / 2, y: 1.5 },
      ];
      expect(harness.run(4, two(0.4)).logic.state).toBe("solid");
      expect(harness.run(4, two(1.0)).logic.state).toBe("liquid");
      expect(harness.run(4, two(2.5)).logic.state).toBe("gas");
    });

    it("works for 50 people on a big floor", () => {
      const harness = newHarness({ width: 12, height: 9 });
      const centre = middleOf(harness.floor);
      expect(harness.run(4, cluster(50, centre, 1)).logic.state).toBe("solid");
      expect(harness.run(4, grid(50, 0.9, centre)).logic.state).toBe("liquid");
      expect(harness.run(4, crowd(50, harness.floor)).logic.state).toBe("gas");
    });

    it("never counts 50 people packed onto a small floor as a gas", () => {
      const harness = newHarness();
      expect(harness.run(4, crowd(50, harness.floor)).logic.state).not.toBe("gas");
    });

    it("goes gas, liquid, solid as two people walk slowly together, changing only twice", () => {
      const harness = newHarness();
      const left = walk({ x: 0.5, y: 1.5 }, { x: 1.8, y: 1.5 }, 8);
      const right = walk({ x: 3.5, y: 1.5 }, { x: 2.2, y: 1.5 }, 8);
      const states = statesDuring(harness, 10, (t) => [left(t), right(t)]);
      expect(states[0]).toBe("gas");
      expect(states.at(-1)).toBe("solid");
      expect(states).toContain("liquid");
      expect(changesIn(states)).toBe(2);
    });

    it("doesn't flicker when the group hovers right at a line", () => {
      const harness = newHarness();
      // Wobble the gap by a few centimetres either side of the solid line.
      const states = statesDuring(harness, 10, (t) => {
        const gap = SOLID_BELOW_M + 0.03 * Math.sin(t * 2 * Math.PI * 1.5);
        return [
          { x: 2 - gap / 2, y: 1.5 },
          { x: 2 + gap / 2, y: 1.5 },
        ];
      });
      // It settles to one state on the way in from gas, and then stays.
      expect(changesIn(states.slice(states.length / 2))).toBe(0);
      expect(changesIn(states)).toBeLessThanOrEqual(2);
    });

    it("keeps each state for a moment, however fast people move", () => {
      const harness = newHarness();
      // Two people jumping together and apart about once a second.
      const states = statesDuring(harness, 12, (t) =>
        Math.floor(t * 2) % 2 === 0
          ? [
              { x: 1.9, y: 1.5 },
              { x: 2.1, y: 1.5 },
            ]
          : [
              { x: 0.2, y: 1.5 },
              { x: 3.8, y: 1.5 },
            ],
      );
      expect(changesIn(states)).toBeLessThanOrEqual(12 / MIN_STATE_S);
    });

    it("isn't fooled by people flickering in and out", () => {
      const harness = newHarness();
      const huddle = cluster(10, middleOf(harness.floor), 0.4);
      harness.run(4, huddle);
      expect(harness.logic.state).toBe("solid");
      // Every few frames the detector loses everyone, or most people.
      const states = statesDuring(harness, 5, (t) => {
        const frame = Math.round(t * 60);
        if (frame % 7 === 0) return [];
        if (frame % 5 === 0) return huddle.slice(0, 1);
        if (frame % 3 === 0) return huddle.slice(0, 6);
        return huddle;
      });
      expect(new Set(states)).toEqual(new Set(["solid"]));
      expect(harness.logic.presence).toBe("group");
    });

    it("turns back into a calm gas once everyone has left", () => {
      const harness = newHarness();
      harness.run(4, cluster(6, middleOf(harness.floor), 0.3));
      expect(harness.logic.state).toBe("solid");
      harness.run(3, []);
      expect(harness.logic).toMatchObject({ state: "gas", presence: "empty" });
    });

    it("still counts a hugging group as a solid when the camera sees them as one", () => {
      const harness = newHarness();
      const centre = middleOf(harness.floor);
      harness.run(4, cluster(4, centre, 0.3));
      harness.run(6, [centre]);
      expect(harness.logic).toMatchObject({ state: "solid", presence: "group" });
    });

    it("stops counting one person as a huddle once the others must have left", () => {
      const harness = newHarness();
      const centre = middleOf(harness.floor);
      harness.run(4, cluster(3, centre, 0.2));
      harness.run(HUDDLE_SECONDS - 1, [centre]);
      expect(harness.logic.presence).toBe("group");
      harness.run(4, [centre]);
      expect(harness.logic).toMatchObject({ state: "gas", presence: "alone" });
    });

    it("treats one person as a lonely gas", () => {
      const harness = newHarness();
      harness.run(4, cluster(6, middleOf(harness.floor), 0.3));
      harness.run(3, [{ x: 1, y: 1 }]);
      expect(harness.logic).toMatchObject({ state: "gas", presence: "alone" });
    });

    it("follows the floor size changing mid-round", () => {
      const harness = newHarness();
      const people = crowd(10, harness.floor); // about 1 m apart
      harness.run(4, people);
      expect(harness.logic.state).toBe("gas"); // spread out over a 4 × 3 floor
      harness.floor = { width: 40, height: 30 };
      harness.run(4, people);
      expect(harness.logic.state).toBe("liquid"); // on a huge floor, 1 m apart is close
      harness.floor = { width: 2, height: 1.5 };
      harness.run(4, people);
      expectParticlesSane(harness.logic, harness.floor);
    });
  });

  describe("the particles", () => {
    it(`has ${PARTICLE_COUNT} particles`, () => {
      expect(new StatesOfMatterLogic().particles).toHaveLength(PARTICLE_COUNT);
    });

    it.each([0, 1, 2, 10, 50])("stay on the floor and never go NaN with %i people", (count) => {
      const harness = newHarness();
      const centre = middleOf(harness.floor);
      harness.run(4, crowd(count, harness.floor));
      expectParticlesSane(harness.logic, harness.floor);
      harness.run(4, grid(count, 0.75, centre));
      expectParticlesSane(harness.logic, harness.floor);
      harness.run(4, cluster(count, centre, 0.3));
      expectParticlesSane(harness.logic, harness.floor);
      // People in a corner, and odd frame times.
      harness.step(cluster(count, { x: 0, y: 0 }, 0.2), 0);
      harness.step(cluster(count, { x: 4, y: 3 }, 0.2), 5);
      harness.run(1, cluster(count, { x: 4, y: 3 }, 0.2));
      expectParticlesSane(harness.logic, harness.floor);
    });

    it("survives a bad frame time or a bad position", () => {
      const harness = newHarness();
      harness.step(
        [
          { x: 1, y: 1 },
          { x: Number.NaN, y: 2 },
        ],
        Number.NaN,
      );
      harness.step(cluster(4, { x: 2, y: 1.5 }, 0.2), Number.POSITIVE_INFINITY);
      expectParticlesSane(harness.logic, harness.floor);
    });

    it("is the same every run with the same random numbers", () => {
      const play = () => {
        const harness = newHarness();
        harness.run(4, crowd(8, harness.floor));
        harness.run(4, cluster(8, middleOf(harness.floor), 0.4));
        return harness.logic.particles.map((p) => [p.x, p.y]);
      };
      expect(play()).toEqual(play());
    });

    const speeds = (logic: StatesOfMatterLogic) =>
      logic.particles.map((p) => Math.hypot(p.vx, p.vy));
    const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

    it("barely move in a solid, flow in a liquid and fly in a gas", () => {
      const harness = newHarness({ width: 2.2, height: 1.8 }); // the proof-of-concept floor
      const centre = middleOf(harness.floor);
      harness.run(10, cluster(4, centre, 0.3));
      expect(harness.logic.state).toBe("solid");
      const solid = average(speeds(harness.logic));
      harness.run(10, grid(4, 0.75, centre));
      expect(harness.logic.state).toBe("liquid");
      const liquid = average(speeds(harness.logic));
      harness.run(10, [
        { x: 0.2, y: 0.2 },
        { x: 2, y: 1.6 },
      ]);
      expect(harness.logic.state).toBe("gas");
      const gas = average(speeds(harness.logic));
      expect(solid).toBeLessThan(0.03);
      expect(liquid).toBeGreaterThan(2 * solid);
      expect(liquid).toBeLessThan(0.15);
      expect(gas).toBeGreaterThan(2 * liquid);
    });

    it("all fly at the same steady speed in a gas, even right next to people", () => {
      const harness = newHarness();
      harness.run(6, crowd(10, harness.floor));
      const staying = harness.logic.particles.filter((p) => !p.escapes);
      for (const p of staying) expect(Math.hypot(p.vx, p.vy)).toBeCloseTo(GAS_SPEED, 2);
    });

    it("partly escape over the edge in a gas, and come back to condense", () => {
      const harness = newHarness({ width: 2.2, height: 1.8 });
      const { width, height } = harness.floor;
      const outside = () =>
        harness.logic.particles.filter((p) => p.x < 0 || p.y < 0 || p.x > width || p.y > height)
          .length;
      harness.run(20, [
        { x: 0.1, y: 0.1 },
        { x: 2.1, y: 1.7 },
      ]);
      expect(harness.logic.state).toBe("gas");
      expect(outside()).toBeGreaterThan(PARTICLE_COUNT * 0.25);
      expect(outside()).toBeLessThan(PARTICLE_COUNT / 2);
      harness.run(8, cluster(4, middleOf(harness.floor), 0.3));
      expect(outside()).toBe(0);
    });

    it("never rush, even when the state changes or people dash about", () => {
      const harness = newHarness();
      const centre = middleOf(harness.floor);
      const scenes = [crowd(6, harness.floor), cluster(6, centre, 0.3), grid(6, 0.75, centre)];
      for (let frame = 0; frame < 60 * 18; frame++) {
        harness.step(scenes[Math.floor(frame / 120) % scenes.length]!);
        expect(Math.max(...speeds(harness.logic))).toBeLessThanOrEqual(GATHER_SPEED + 1e-9);
      }
    });

    it("don't jitter in a solid when detections do", () => {
      const harness = newHarness();
      const random = seeded(2);
      const huddle = cluster(6, middleOf(harness.floor), 0.3);
      const shaky = () =>
        huddle.map((p) => ({ x: p.x + (random() - 0.5) * 0.1, y: p.y + (random() - 0.5) * 0.1 }));
      for (let frame = 0; frame < 60 * 12; frame++) harness.step(shaky());
      expect(harness.logic.state).toBe("solid");
      expect(average(speeds(harness.logic))).toBeLessThan(0.03);
    });

    it("gather around the players in a liquid", () => {
      const harness = newHarness({ width: 8, height: 6 });
      const people = grid(4, 1.0, { x: 2, y: 2 }); // a loose group in one corner
      harness.run(25, people); // a long, slow way to come across this big floor
      expect(harness.logic.state).toBe("liquid");
      const near = harness.logic.particles.filter((p) =>
        people.some((person) => Math.hypot(p.x - person.x, p.y - person.y) < 1),
      );
      expect(near.length).toBeGreaterThan(0.9 * harness.logic.particles.length);
    });

    it("lock into a lattice around the group in a solid", () => {
      const harness = newHarness();
      const centre = middleOf(harness.floor);
      harness.run(12, cluster(6, centre, 0.3));
      expect(harness.logic.state).toBe("solid");
      const lattice = hexLattice(PARTICLE_COUNT);
      const furthest = Math.hypot(lattice.at(-1)!.x, lattice.at(-1)!.y) * LATTICE_GAP_M;
      for (const p of harness.logic.particles) {
        expect(Math.hypot(p.x - centre.x, p.y - centre.y)).toBeLessThan(furthest + 0.1);
      }
    });
  });

  describe("the lattice", () => {
    it("has the requested number of places, nearest the middle first, 1 apart", () => {
      const places = hexLattice(50);
      expect(places).toHaveLength(50);
      expect(places[0]).toEqual({ x: 0, y: 0 });
      const distances = places.map((p) => Math.hypot(p.x, p.y));
      expect(distances).toEqual([...distances].sort((a, b) => a - b));
      expect(typicalGap(places)).toBeCloseTo(1);
    });
  });
});
