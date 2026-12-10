import { describe, expect, it } from "vitest";
import type { Detection, Detections } from "@blsc/contract";
import { Floor, STALE_AFTER_SECONDS } from "../src/floor.ts";

function detections(people: Partial<Detection>[]): Detections {
  return {
    v: 0,
    type: "detections",
    t: 0,
    detector: "simulated",
    frame: [1280, 720],
    detections: people.map((p) => ({ kind: "person", x: 0, y: 0, confidence: null, ...p })),
  };
}

describe("Floor", () => {
  it("is empty and not live before any detections arrive", () => {
    const floor = new Floor();
    expect(floor.isLive(0)).toBe(false);
    expect(floor.peopleOnScreen(1000, 500, 0)).toEqual([]);
  });

  it("places people on the screen", () => {
    const floor = new Floor();
    floor.update(
      detections([
        { x: 0.5, y: 0.5 },
        { x: 0, y: 1 },
      ]),
      10,
    );
    expect(floor.peopleOnScreen(1000, 500, 10)).toEqual([
      { x: 500, y: 250 },
      { x: 0, y: 500 },
    ]);
  });

  it("only counts detections of people", () => {
    const floor = new Floor();
    floor.update(detections([{ kind: "marker", x: 0.5, y: 0.5 }]), 10);
    expect(floor.peopleOnScreen(100, 100, 10)).toEqual([]);
  });

  it("handles a crowd (SPEC.md G-6)", () => {
    const floor = new Floor();
    const crowd = Array.from({ length: 50 }, (_, i) => ({ x: i / 50, y: 0.5 }));
    floor.update(detections(crowd), 10);
    expect(floor.peopleOnScreen(100, 100, 10)).toHaveLength(50);
  });

  it("forgets people when detections stop arriving (SPEC.md G-7)", () => {
    const floor = new Floor();
    floor.update(detections([{ x: 0.5, y: 0.5 }]), 10);
    expect(floor.isLive(10 + STALE_AFTER_SECONDS)).toBe(true);
    expect(floor.isLive(10 + STALE_AFTER_SECONDS + 0.01)).toBe(false);
    expect(floor.peopleOnScreen(100, 100, 12)).toEqual([]);
  });
});
