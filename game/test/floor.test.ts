import { describe, expect, it } from "vitest";
import type { Corners, Detection, Detections } from "@blsc/contract";
import {
  EDGE_MARGIN_METRES,
  Floor,
  KEEP_MISSING_SECONDS,
  MATCH_DISTANCE,
  STALE_AFTER_SECONDS,
} from "../src/floor.ts";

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

/** A floor of 4 × 3 m that fills the middle 80% of the image. */
const INNER_CORNERS: Corners = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.9, 0.9],
  [0.1, 0.9],
];

describe("Floor", () => {
  it("is empty and not live before any detections arrive", () => {
    const floor = new Floor();
    expect(floor.isLive(0)).toBe(false);
    expect(floor.people(0)).toEqual([]);
  });

  it("uses the default floor size until settings arrive", () => {
    expect(new Floor().size).toEqual({ width: 4, height: 3 });
  });

  it("maps the whole image onto the floor until calibrated", () => {
    const floor = new Floor({ width: 4, height: 3 });
    floor.update(
      detections([
        { x: 0.5, y: 0.5 },
        { x: 0, y: 1 },
      ]),
      10,
    );
    expect(floor.people(10)).toEqual([
      { x: 2, y: 1.5 },
      { x: 0, y: 3 },
    ]);
  });

  it("uses calibration corners", () => {
    const floor = new Floor({ width: 4, height: 3 });
    expect(floor.setCorners(INNER_CORNERS).ok).toBe(true);
    floor.update(detections([{ x: 0.1, y: 0.9 }]), 10);
    const [person] = floor.people(10);
    expect(person!.x).toBeCloseTo(0);
    expect(person!.y).toBeCloseTo(3);
  });

  it("keeps the old calibration when new corners are refused", () => {
    const floor = new Floor({ width: 4, height: 3 });
    floor.setCorners(INNER_CORNERS);
    const result = floor.setCorners([
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.ok).toBe(false);
    floor.update(detections([{ x: 0.5, y: 0.5 }]), 10);
    const [person] = floor.people(10);
    expect(person!.x).toBeCloseTo(2);
    expect(person!.y).toBeCloseTo(1.5);
  });

  it("applies a new floor size straight away, keeping the corners", () => {
    const floor = new Floor({ width: 4, height: 3 });
    floor.setCorners(INNER_CORNERS);
    expect(floor.setSize({ width: 6, height: 2 }).ok).toBe(true);
    expect(floor.size).toEqual({ width: 6, height: 2 });
    floor.update(detections([{ x: 0.9, y: 0.9 }]), 10);
    const [person] = floor.people(10);
    expect(person!.x).toBeCloseTo(6);
    expect(person!.y).toBeCloseTo(2);
  });

  it("refuses a floor with no size", () => {
    const floor = new Floor();
    expect(floor.setSize({ width: 0, height: 3 }).ok).toBe(false);
    expect(floor.size).toEqual({ width: 4, height: 3 });
  });

  it("puts people just outside the tape on its edge, and drops people further out", () => {
    const floor = new Floor({ width: 4, height: 3 });
    floor.setCorners(INNER_CORNERS);
    // 0.1 of the image is 0.5 m on this floor: image x 0.08 is 0.1 m outside
    // the left edge, image x 0 is 0.5 m outside.
    expect(EDGE_MARGIN_METRES).toBeGreaterThan(0.1);
    expect(EDGE_MARGIN_METRES).toBeLessThan(0.5);
    floor.update(
      detections([
        { x: 0.08, y: 0.5 },
        { x: 0, y: 0.5 },
      ]),
      10,
    );
    const people = floor.people(10);
    expect(people).toHaveLength(1);
    expect(people[0]!.x).toBe(0);
    expect(people[0]!.y).toBeCloseTo(1.5);
  });

  it("drops points on or beyond the horizon of a steeply tilted floor", () => {
    const floor = new Floor({ width: 4, height: 3 });
    // The far edge looks tiny, so the horizon is at y = 4/9, inside the image.
    floor.setCorners([
      [0.45, 0.5],
      [0.55, 0.5],
      [1, 1],
      [0, 1],
    ]);
    floor.update(
      detections([
        { x: 0.5, y: 4 / 9 },
        { x: 0.5, y: 0.2 },
        { x: 0.5, y: 0.75 },
      ]),
      10,
    );
    expect(floor.people(10)).toHaveLength(1);
  });

  it("only counts detections of people", () => {
    const floor = new Floor();
    floor.update(detections([{ kind: "marker", x: 0.5, y: 0.5 }]), 10);
    expect(floor.people(10)).toEqual([]);
  });

  it("handles an empty floor and a crowd of 50 (SPEC.md G-6)", () => {
    const floor = new Floor();
    floor.update(detections([]), 10);
    expect(floor.people(10)).toEqual([]);
    expect(floor.isLive(10)).toBe(true);

    const crowd = Array.from({ length: 50 }, (_, i) => ({
      x: (i % 10) / 10,
      y: Math.floor(i / 10) / 5,
    }));
    floor.update(detections(crowd), 10.1);
    expect(floor.people(10.1)).toHaveLength(50);
  });

  it("forgets people when detections stop arriving (SPEC.md G-7)", () => {
    const floor = new Floor();
    floor.update(detections([{ x: 0.5, y: 0.5 }]), 10);
    expect(floor.isLive(10 + STALE_AFTER_SECONDS)).toBe(true);
    expect(floor.isLive(10 + STALE_AFTER_SECONDS + 0.01)).toBe(false);
    expect(floor.people(12)).toEqual([]);
  });

  describe("smoothing (SPEC.md G-8)", () => {
    it("shows someone new straight away, where they are", () => {
      const floor = new Floor({ width: 4, height: 3 });
      floor.update(detections([{ x: 0.25, y: 0.5 }]), 10);
      expect(floor.people(10)).toEqual([{ x: 1, y: 1.5 }]);
    });

    it("glides towards a new position rather than jumping", () => {
      const floor = new Floor({ width: 4, height: 3 });
      floor.update(detections([{ x: 0.25, y: 0.5 }]), 10); // x = 1 m
      floor.update(detections([{ x: 0.375, y: 0.5 }]), 10.2); // x = 1.5 m

      expect(floor.people(10.2)[0]!.x).toBe(1);
      floor.advance(1 / 60);
      const partWay = floor.people(10.2)[0]!.x;
      expect(partWay).toBeGreaterThan(1);
      expect(partWay).toBeLessThan(1.5);
      floor.advance(1);
      expect(floor.people(10.2)[0]!.x).toBeCloseTo(1.5, 3);
    });

    it("moves the same distance whatever the frame rate", () => {
      const fast = new Floor({ width: 4, height: 3 });
      const slow = new Floor({ width: 4, height: 3 });
      for (const floor of [fast, slow]) {
        floor.update(detections([{ x: 0.25, y: 0.5 }]), 10);
        floor.update(detections([{ x: 0.5, y: 0.5 }]), 10.1);
      }
      for (let i = 0; i < 6; i++) fast.advance(1 / 60);
      slow.advance(0.1);
      expect(fast.people(10.1)[0]!.x).toBeCloseTo(slow.people(10.1)[0]!.x, 9);
    });

    it("pairs each detection with the nearest marker, so two people don't swap", () => {
      const floor = new Floor({ width: 4, height: 3 });
      floor.update(
        detections([
          { x: 0.25, y: 0.5 },
          { x: 0.75, y: 0.5 },
        ]),
        10,
      );
      // Both step 0.2 m right; the list arrives in the other order.
      floor.update(
        detections([
          { x: 0.8, y: 0.5 },
          { x: 0.3, y: 0.5 },
        ]),
        10.1,
      );
      floor.advance(1);
      const xs = floor
        .people(10.1)
        .map((p) => p.x)
        .sort((a, b) => a - b);
      expect(xs[0]).toBeCloseTo(1.2, 3);
      expect(xs[1]).toBeCloseTo(3.2, 3);
      expect(xs).toHaveLength(2);
    });

    it("treats a jump further than MATCH_DISTANCE as someone new", () => {
      const floor = new Floor({ width: 4, height: 3 });
      floor.update(detections([{ x: 0, y: 0.5 }]), 10);
      const far = (MATCH_DISTANCE + 0.5) / 4; // in image units on a 4 m floor
      floor.update(detections([{ x: far, y: 0.5 }]), 10.1);
      // The new position shows at once; the old marker lingers briefly.
      expect(floor.people(10.1).map((p) => p.x)).toEqual([0, MATCH_DISTANCE + 0.5]);
      floor.update(detections([{ x: far, y: 0.5 }]), 10.1 + KEEP_MISSING_SECONDS + 0.05);
      expect(floor.people(10.5)).toHaveLength(1);
    });

    it("keeps a marker through a brief miss, then lets it go", () => {
      const floor = new Floor({ width: 4, height: 3 });
      floor.update(detections([{ x: 0.5, y: 0.5 }]), 10);
      floor.update(detections([]), 10.1);
      expect(floor.people(10.1)).toHaveLength(1);
      floor.update(detections([]), 10 + KEEP_MISSING_SECONDS + 0.05);
      expect(floor.people(10.4)).toHaveLength(0);
    });

    it("starts afresh after a gap instead of sliding from old positions", () => {
      const floor = new Floor({ width: 4, height: 3 });
      floor.update(detections([{ x: 0.25, y: 0.5 }]), 10);
      floor.update(detections([{ x: 0.3, y: 0.5 }]), 10 + STALE_AFTER_SECONDS + 1);
      expect(floor.people(12)).toEqual([{ x: 1.2, y: 1.5 }]);
    });

    it("ignores nonsense frame times", () => {
      const floor = new Floor({ width: 4, height: 3 });
      floor.update(detections([{ x: 0.25, y: 0.5 }]), 10);
      floor.update(detections([{ x: 0.3, y: 0.5 }]), 10.1);
      floor.advance(-1);
      floor.advance(Number.NaN);
      expect(floor.people(10.1)).toEqual([{ x: 1, y: 1.5 }]);
    });
  });
});

describe("Floor rotation", () => {
  // Someone standing near the image's top left corner, 10% in from each edge.
  const nearImageTopLeft = detections([{ x: 0.1, y: 0.1 }]);

  function personAt(rotation: 0 | 90 | 180 | 270) {
    const floor = new Floor({ width: 4, height: 3 });
    expect(floor.setRotation(rotation)).toEqual(expect.objectContaining({ ok: true }));
    floor.update(nearImageTopLeft, 0);
    const [person] = floor.people(0);
    return person!;
  }

  it("keeps the camera's view as it is at 0 degrees", () => {
    const person = personAt(0);
    expect(person.x).toBeCloseTo(0.4); // 10% of 4 m
    expect(person.y).toBeCloseTo(0.3); // 10% of 3 m
  });

  it("turns the view a quarter clockwise at 90 degrees: the image's top left is the floor's top right", () => {
    const person = personAt(90);
    expect(person.x).toBeCloseTo(4 - 0.4);
    expect(person.y).toBeCloseTo(0.3);
  });

  it("turns the view upside down at 180 degrees: the image's top left is the floor's bottom right", () => {
    const person = personAt(180);
    expect(person.x).toBeCloseTo(4 - 0.4);
    expect(person.y).toBeCloseTo(3 - 0.3);
  });

  it("turns the view a quarter anticlockwise at 270 degrees: the image's top left is the floor's bottom left", () => {
    const person = personAt(270);
    expect(person.x).toBeCloseTo(0.4);
    expect(person.y).toBeCloseTo(3 - 0.3);
  });

  it("keeps the floor size and the tape corners as given", () => {
    const floor = new Floor({ width: 4, height: 3 });
    floor.setCorners(INNER_CORNERS);
    floor.setRotation(90);
    expect(floor.size).toEqual({ width: 4, height: 3 });
    expect(floor.corners).toEqual(INNER_CORNERS);
  });

  it("keeps the rotation when new corners or a new size arrive", () => {
    const floor = new Floor({ width: 4, height: 3 });
    floor.setRotation(180);
    floor.setCorners(INNER_CORNERS);
    floor.setSize({ width: 8, height: 6 });
    // The image's top left tape corner is now the floor's bottom right.
    floor.update(detections([{ x: 0.1, y: 0.1 }]), 0);
    const [person] = floor.people(0);
    expect(person!.x).toBeCloseTo(8);
    expect(person!.y).toBeCloseTo(6);
  });

  it("forgets the people it had when the rotation changes", () => {
    const floor = new Floor({ width: 4, height: 3 });
    floor.update(nearImageTopLeft, 0);
    floor.setRotation(90);
    expect(floor.people(0)).toEqual([]);
  });
});
