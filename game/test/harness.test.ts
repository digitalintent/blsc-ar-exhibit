/**
 * Tests for the harness itself, and the end-to-end example from issue #8:
 * a test mode can be registered, switched to and played with simulated
 * people. The "zone" mode here exists only in this file. It's also a sketch
 * of how a real cooperative mode's rules can be tested.
 */
import { describe, expect, it } from "vitest";
import type { FloorPoint, FloorSize, ModeLogic } from "../src/modes/api.ts";
import { checkModes } from "../src/modes/registry.ts";
import { ModeSwitcher } from "../src/modes/switcher.ts";
import { cluster, crowd, ModeHarness, walk } from "./harness.ts";

/** Win by having at least `needed` people in the left half for 2 seconds. */
class ZoneLogic implements ModeLogic {
  readonly needed: number;
  secondsFilled = 0;
  won = false;
  frames = 0;
  lastFloor: FloorSize | null = null;

  constructor(needed: number) {
    this.needed = needed;
  }

  update(people: readonly FloorPoint[], dt: number, floor: FloorSize): void {
    this.frames += 1;
    this.lastFloor = floor;
    const inZone = people.filter((p) => p.x < floor.width / 2).length;
    this.secondsFilled = inZone >= this.needed ? this.secondsFilled + dt : 0;
    if (this.secondsFilled >= 2) this.won = true;
  }
}

const zoneInfo = {
  id: "zone",
  name: "Zone",
  category: "cooperative",
  description: "Fill the left half.",
};

describe("a test mode, end to end", () => {
  it("can be registered, switched to and played", () => {
    const modes = checkModes([{ folder: "zone", info: zoneInfo }]);
    expect(modes).toHaveLength(1);

    const started: string[] = [];
    const switcher = new ModeSwitcher(modes, { start: (id) => started.push(id), stop: () => {} });
    switcher.switchTo("zone");
    expect(switcher.current).toBe("zone");
    expect(started).toEqual(["zone"]);

    // Ten people wander in from the right, gather on the left and stay.
    const harness = new ModeHarness(new ZoneLogic(10));
    const walkers = crowd(10, harness.floor).map((spot) =>
      walk({ x: 3.8, y: spot.y }, { x: spot.x / 2, y: spot.y }, 2),
    );
    harness.run(2, (t) => walkers.map((w) => w(t)));
    expect(harness.logic.won).toBe(false);
    harness.run(2.1, (t) => walkers.map((w) => w(2 + t)));
    expect(harness.logic.won).toBe(true);
  });

  it("copes with people appearing and disappearing mid-round", () => {
    const harness = new ModeHarness(new ZoneLogic(5));
    const group = cluster(6, { x: 1, y: 1.5 }, 0.4);
    // Someone keeps vanishing for a frame (the detector misses them), so the
    // count dips under five and the timer restarts.
    harness.run(3, (t) => (Math.floor(t * 60) % 30 === 0 ? group.slice(0, 4) : group));
    expect(harness.logic.won).toBe(false);
    // Then they stand still and visible.
    harness.run(2.1, group);
    expect(harness.logic.won).toBe(true);
  });

  it("handles a crowd of 50 and an empty floor without errors", () => {
    const harness = new ModeHarness(new ZoneLogic(1));
    expect(() => harness.run(1, crowd(50, harness.floor)).run(1, [])).not.toThrow();
  });
});

describe("ModeHarness", () => {
  it("steps at 60 frames a second by default and keeps time", () => {
    const harness = new ModeHarness(new ZoneLogic(1)).run(2, []);
    expect(harness.frames).toBe(120);
    expect(harness.time).toBeCloseTo(2, 9);
  });

  it("passes the floor size, which a test can change mid-run", () => {
    const harness = new ModeHarness(new ZoneLogic(1), { floor: { width: 6, height: 4 }, fps: 30 });
    harness.step([]);
    expect(harness.logic.lastFloor).toEqual({ width: 6, height: 4 });
    harness.floor = { width: 2, height: 2 };
    harness.run(1, []);
    expect(harness.logic.lastFloor).toEqual({ width: 2, height: 2 });
    expect(harness.frames).toBe(31);
  });
});

describe("simulated people", () => {
  it("crowd spreads people over the floor", () => {
    const floor = { width: 4, height: 3 };
    const people = crowd(12, floor);
    expect(people).toHaveLength(12);
    for (const p of people) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(floor.width);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(floor.height);
    }
    expect(new Set(people.map((p) => `${p.x},${p.y}`)).size).toBe(12);
    expect(crowd(0)).toEqual([]);
  });

  it("cluster keeps people close together", () => {
    const people = cluster(5, { x: 2, y: 1 }, 0.3);
    for (const p of people) expect(Math.hypot(p.x - 2, p.y - 1)).toBeCloseTo(0.3, 9);
    expect(cluster(1, { x: 2, y: 1 })).toEqual([{ x: 2, y: 1 }]);
  });

  it("walk goes from start to end and then stands still", () => {
    const w = walk({ x: 0, y: 0 }, { x: 2, y: 4 }, 2);
    expect(w(0)).toEqual({ x: 0, y: 0 });
    expect(w(1)).toEqual({ x: 1, y: 2 });
    expect(w(5)).toEqual({ x: 2, y: 4 });
  });
});
