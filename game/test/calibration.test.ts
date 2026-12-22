import { describe, expect, it } from "vitest";
import type { Corners, Point } from "@blsc/contract";
import {
  applyMatrix,
  checkCorners,
  computeCalibration,
  FULL_IMAGE_CORNERS,
  imageToFloor,
  invert,
  multiply,
  type Calibration,
  type FloorSize,
  type Matrix3,
  turnCorners,
} from "../src/calibration.ts";

function calibrate(corners: Corners, floor: FloorSize): Calibration {
  const result = computeCalibration(corners, floor);
  if (!result.ok) throw new Error(result.reason);
  return result.calibration;
}

function refusal(corners: Corners, floor: FloorSize = { width: 4, height: 3 }): string {
  const result = computeCalibration(corners, floor);
  if (result.ok) throw new Error("expected the corners to be refused");
  return result.reason;
}

function expectPoint(actual: { x: number; y: number } | null, x: number, y: number): void {
  expect(actual).not.toBeNull();
  expect(actual!.x).toBeCloseTo(x, 9);
  expect(actual!.y).toBeCloseTo(y, 9);
}

/** A camera looking at the floor from the bottom edge: the far side looks narrower. */
const TRAPEZOID: Corners = [
  [0.25, 0],
  [0.75, 0],
  [1, 1],
  [0, 1],
];

describe("computeCalibration", () => {
  it("maps the unit square to itself on a 1 × 1 floor (identity)", () => {
    const calibration = calibrate(FULL_IMAGE_CORNERS, { width: 1, height: 1 });
    expectPoint(imageToFloor(calibration, [0.3, 0.7]), 0.3, 0.7);
    calibration.imageToFloor.forEach((value, i) => {
      expect(value).toBeCloseTo([1, 0, 0, 0, 1, 0, 0, 0, 1][i]!, 12);
    });
  });

  it("stretches the full image over the floor size (scale)", () => {
    const calibration = calibrate(FULL_IMAGE_CORNERS, { width: 4, height: 3 });
    expectPoint(imageToFloor(calibration, [0, 0]), 0, 0);
    expectPoint(imageToFloor(calibration, [0.5, 0.5]), 2, 1.5);
    expectPoint(imageToFloor(calibration, [1, 1]), 4, 3);
  });

  it("handles a floor that fills only part of the image (scale and shift)", () => {
    const corners: Corners = [
      [0.1, 0.2],
      [0.9, 0.2],
      [0.9, 0.8],
      [0.1, 0.8],
    ];
    const calibration = calibrate(corners, { width: 8, height: 6 });
    expectPoint(imageToFloor(calibration, [0.1, 0.2]), 0, 0);
    expectPoint(imageToFloor(calibration, [0.5, 0.5]), 4, 3);
    expectPoint(imageToFloor(calibration, [0.2, 0.35]), 1, 1.5);
  });

  it("puts each tape corner on its floor corner (perspective)", () => {
    const calibration = calibrate(TRAPEZOID, { width: 4, height: 3 });
    expectPoint(imageToFloor(calibration, TRAPEZOID[0]), 0, 0);
    expectPoint(imageToFloor(calibration, TRAPEZOID[1]), 4, 0);
    expectPoint(imageToFloor(calibration, TRAPEZOID[2]), 4, 3);
    expectPoint(imageToFloor(calibration, TRAPEZOID[3]), 0, 3);
  });

  it("finds the floor's centre where the tape's diagonals cross, not mid-image (perspective)", () => {
    // The diagonals of the trapezoid cross at (0.5, 1/3). Perspective keeps
    // straight lines straight, so that's where the floor's centre is: the
    // far half of the floor takes up only a third of the image.
    const calibration = calibrate(TRAPEZOID, { width: 4, height: 3 });
    expectPoint(imageToFloor(calibration, [0.5, 1 / 3]), 2, 1.5);
    const midImage = imageToFloor(calibration, [0.5, 0.5])!;
    expect(midImage.y).toBeGreaterThan(1.5);
  });

  it("goes there and back again (round trip)", () => {
    const corners: Corners = [
      [0.2, 0.15],
      [0.85, 0.1],
      [0.95, 0.9],
      [0.05, 0.8],
    ];
    const calibration = calibrate(corners, { width: 5, height: 3.5 });
    const floorToImage = invert(calibration.imageToFloor)!;
    for (const point of [
      [0.5, 0.5],
      [0.3, 0.2],
      [0.8, 0.85],
    ] as Point[]) {
      const onFloor = imageToFloor(calibration, point)!;
      const back = applyMatrix(floorToImage, onFloor.x, onFloor.y)!;
      expect(back[0]).toBeCloseTo(point[0], 9);
      expect(back[1]).toBeCloseTo(point[1], 9);
    }
  });

  it("keeps a copy of the corners and floor size it used", () => {
    const calibration = calibrate(TRAPEZOID, { width: 4, height: 3 });
    expect(calibration.corners).toEqual(TRAPEZOID);
    expect(calibration.floor).toEqual({ width: 4, height: 3 });
  });

  describe("refuses corners that can't make a floor", () => {
    it("two corners in the same place", () => {
      const reason = refusal([
        [0, 0],
        [0, 0],
        [1, 1],
        [0, 1],
      ]);
      expect(reason).toMatch(/top left and top right are in the same place/);
    });

    it("three corners in a line", () => {
      const reason = refusal([
        [0, 0],
        [0.5, 0.5],
        [1, 1],
        [0, 1],
      ]);
      expect(reason).toMatch(/in a line/);
    });

    it("all four corners in a line", () => {
      const reason = refusal([
        [0, 0.5],
        [0.3, 0.5],
        [0.6, 0.5],
        [0.9, 0.5],
      ]);
      expect(reason).toMatch(/in a line/);
    });

    it("corners in the wrong order (crossed over)", () => {
      const reason = refusal([
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]);
      expect(reason).toMatch(/cross over/);
    });

    it("a dented (not convex) shape", () => {
      const reason = refusal([
        [0, 0],
        [1, 0],
        [0.4, 0.4],
        [0, 1],
      ]);
      expect(reason).toMatch(/cross over/);
    });

    it("a tiny shape", () => {
      const reason = refusal([
        [0.5, 0.5],
        [0.53, 0.5],
        [0.53, 0.53],
        [0.5, 0.53],
      ]);
      expect(reason).toMatch(/too close together/);
    });

    it("numbers that aren't numbers", () => {
      const reason = refusal([
        [Number.NaN, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]);
      expect(reason).toMatch(/four corners/);
      expect(checkCorners([[0, 0]] as unknown as Corners)).toMatch(/four corners/);
    });

    it("a floor with no size", () => {
      expect(refusal(FULL_IMAGE_CORNERS, { width: 0, height: 3 })).toMatch(/more than zero/);
      expect(refusal(FULL_IMAGE_CORNERS, { width: 4, height: -1 })).toMatch(/more than zero/);
    });
  });
});

describe("imageToFloor", () => {
  it("returns null for a point on the horizon instead of infinity", () => {
    const calibration = calibrate(TRAPEZOID, { width: 4, height: 3 });
    // The trapezoid's slanted sides meet (the vanishing point) at (0.5, -1),
    // on the horizon: infinitely far away on the floor.
    expect(imageToFloor(calibration, [0.5, -1])).toBeNull();
  });
});

describe("matrix helpers", () => {
  it("multiplies by the inverse to get the identity", () => {
    const m: Matrix3 = [2, 1, 0, 0, 3, 1, 0.1, 0, 1];
    const product = multiply(m, invert(m)!);
    product.forEach((value, i) => {
      expect(value).toBeCloseTo([1, 0, 0, 0, 1, 0, 0, 0, 1][i]!, 12);
    });
  });

  it("can't invert a flat matrix", () => {
    expect(invert([1, 2, 3, 2, 4, 6, 0, 0, 1])).toBeNull();
  });
});

describe("turnCorners", () => {
  const corners: Corners = [
    [0.1, 0.2],
    [0.8, 0.1],
    [0.9, 0.9],
    [0.2, 0.8],
  ];
  const [tl, tr, br, bl] = corners;

  it("leaves the corners alone at 0 degrees", () => {
    expect(turnCorners(corners, 0)).toEqual(corners);
  });

  it("starts from the bottom left corner at 90 degrees", () => {
    expect(turnCorners(corners, 90)).toEqual([bl, tl, tr, br]);
  });

  it("starts from the bottom right corner at 180 degrees", () => {
    expect(turnCorners(corners, 180)).toEqual([br, bl, tl, tr]);
  });

  it("starts from the top right corner at 270 degrees", () => {
    expect(turnCorners(corners, 270)).toEqual([tr, br, bl, tl]);
  });
});
