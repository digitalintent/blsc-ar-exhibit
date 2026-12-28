/**
 * Calibration: turning a point in the camera image into a point on the floor
 * (SPEC.md G-1).
 *
 * THE IDEA
 *
 * The camera looks down at the floor from an angle, so the taped rectangle
 * on the floor shows up in the image as a squashed four-sided shape: the far
 * edge looks shorter than the near edge. Staff mark the four tape corners in
 * the image (top left, top right, bottom right, bottom left). We know where
 * those corners really are: the corners of a rectangle `width` × `height`
 * metres. From those four pairs we work out a "perspective transform" (also
 * called a homography) that undoes the squashing for every other point.
 *
 * A perspective transform is a 3 × 3 grid of numbers, m0..m8. To move a point
 * (x, y) with it:
 *
 *     X = m0·x + m1·y + m2
 *     Y = m3·x + m4·y + m5
 *     W = m6·x + m7·y + m8
 *     result = (X / W, Y / W)
 *
 * Dividing by W is what makes things further away get stretched more. With
 * m6 = m7 = 0 and m8 = 1 there is no perspective at all, just stretching,
 * turning and sliding.
 *
 * HOW WE FIND THE NUMBERS
 *
 * There is a well-known short recipe (Heckbert, 1989) for the transform that
 * takes the corners of a 1 × 1 square to any four corners. We use it to get
 * "square → tape corners in the image", turn that around (invert it) to get
 * "image → square", then stretch the square to the floor size in metres.
 *
 * Positions on the floor are in metres with the origin at the top left tape
 * corner, x to the right (towards top right) and y down (towards bottom left).
 */
import type { Corners, ExhibitSettings, Point } from "@blsc/contract";

/** The floor rectangle's size in metres (from settings, SPEC.md C-4b). */
export interface FloorSize {
  width: number;
  height: number;
}

/**
 * How far to turn the camera's view clockwise, in degrees, so the floor on
 * the wall matches the floor as players see it (the `floor_rotation` setting).
 */
export type FloorRotation = ExhibitSettings["floor_rotation"];

/** A position on the floor in metres. Origin top left, x right, y down. */
export interface FloorPoint {
  x: number;
  y: number;
}

/** A 3 × 3 matrix stored row by row: [m0, m1, m2, m3, m4, m5, m6, m7, m8]. */
export type Matrix3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/** A ready-to-use image → floor transform. */
export interface Calibration {
  corners: Corners;
  floor: FloorSize;
  /** Image (normalized 0–1) → floor (metres). */
  imageToFloor: Matrix3;
}

export type CalibrationResult =
  { ok: true; calibration: Calibration } | { ok: false; reason: string };

/**
 * Used until staff calibrate: the whole camera image is the floor. Good
 * enough for development with simulated people, the mouse or a webcam.
 */
export const FULL_IMAGE_CORNERS: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/**
 * Corners closer together than this (in normalized image units, so 0.02 is
 * 2% of the image width) are treated as the same point. Real tape corners
 * are much further apart than this.
 */
const MIN_CORNER_DISTANCE = 0.02;

/**
 * The tape shape must cover at least this fraction of the image. Anything
 * smaller is almost certainly a mistake, and a tiny shape would magnify
 * detection noise into big jumps on the floor.
 */
const MIN_AREA = 0.001;

/**
 * Work out the image → floor transform from the four tape corners.
 *
 * Never throws. Corners that can't describe a floor (repeated, in a line,
 * crossed over, tiny) are refused with a reason a person can act on.
 */
export function computeCalibration(corners: Corners, floor: FloorSize): CalibrationResult {
  const problem = checkFloorSize(floor) ?? checkCorners(corners);
  if (problem) return { ok: false, reason: problem };

  const squareToImage = squareToQuad(corners);
  const imageToSquare = invert(squareToImage);
  if (!imageToSquare) return { ok: false, reason: "The corners don't make a usable shape." };

  // Stretch the 1 × 1 square to the floor size in metres.
  const squareToFloor: Matrix3 = [floor.width, 0, 0, 0, floor.height, 0, 0, 0, 1];
  const imageToFloor = multiply(squareToFloor, imageToSquare);
  return { ok: true, calibration: { corners, floor: { ...floor }, imageToFloor } };
}

/**
 * Where a point in the camera image is on the floor, in metres.
 *
 * Returns null for points the transform can't place (on or beyond the
 * horizon of the tilted floor), so callers can simply drop them.
 */
export function imageToFloor(calibration: Calibration, point: Point): FloorPoint | null {
  const result = applyMatrix(calibration.imageToFloor, point[0], point[1]);
  return result ? { x: result[0], y: result[1] } : null;
}

/** The transform the other way: floor (metres) → image (normalized 0–1). */
export function floorToImage(calibration: Calibration): Matrix3 | null {
  return invert(calibration.imageToFloor);
}

/** Apply a 3 × 3 transform to (x, y). Null if the point lands at infinity. */
export function applyMatrix(m: Matrix3, x: number, y: number): [number, number] | null {
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = m;
  const X = m0 * x + m1 * y + m2;
  const Y = m3 * x + m4 * y + m5;
  const W = m6 * x + m7 * y + m8;
  if (Math.abs(W) < 1e-12) return null;
  const result: [number, number] = [X / W, Y / W];
  return Number.isFinite(result[0]) && Number.isFinite(result[1]) ? result : null;
}

function checkFloorSize(floor: FloorSize): string | null {
  const valid = (n: number) => Number.isFinite(n) && n > 0;
  return valid(floor.width) && valid(floor.height)
    ? null
    : "The floor width and height must be more than zero.";
}

/** Why these corners can't be used, or null if they're fine. */
export function checkCorners(corners: Corners): string | null {
  if (corners.length !== 4 || !corners.every(isFinitePoint)) {
    return "Calibration needs exactly four corners, each with an x and a y.";
  }

  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      if (distance(corners[i]!, corners[j]!) < MIN_CORNER_DISTANCE) {
        return `Corners ${CORNER_NAMES[i]} and ${CORNER_NAMES[j]} are in the same place.`;
      }
    }
  }

  // Walk round the shape. At each corner, the "turn" (cross product of the
  // two edges meeting there) says whether we turn left or right. A proper
  // four-sided shape, with corners given in order, turns the same way at
  // every corner. A turn of almost zero means three corners are in a line.
  const turns = corners.map((corner, i) => {
    const before = corners[(i + 3) % 4]!;
    const after = corners[(i + 1) % 4]!;
    return cross(subtract(corner, before), subtract(after, corner));
  });
  if (turns.some((turn) => Math.abs(turn) < 1e-9)) {
    return "Three of the corners are in a line, so they can't be the corners of a floor.";
  }
  const allSameWay = turns.every((turn) => turn > 0) || turns.every((turn) => turn < 0);
  if (!allSameWay) {
    return "The corners cross over. They must go round the floor in order: top left, top right, bottom right, bottom left.";
  }
  if (Math.abs(area(corners)) < MIN_AREA) {
    return "The corners are too close together to make a floor.";
  }
  return null;
}

const CORNER_NAMES = ["top left", "top right", "bottom right", "bottom left"];

function isFinitePoint(point: Point): boolean {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
}

function subtract(a: Point, b: Point): Point {
  return [a[0] - b[0], a[1] - b[1]];
}

function cross(a: Point, b: Point): number {
  return a[0] * b[1] - a[1] * b[0];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Area of a four-sided shape (the "shoelace formula"). Signed by direction. */
function area(corners: Corners): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) sum += cross(corners[i]!, corners[(i + 1) % 4]!);
  return sum / 2;
}

/**
 * The transform taking the unit square's corners (0,0), (1,0), (1,1), (0,1)
 * to the four given corners, in that order (Heckbert's closed form).
 *
 * The bottom row (g, h) is the perspective part. It is worked out from how
 * far the shape is from a parallelogram: for a parallelogram, sx and sy are
 * zero, so g and h are zero and there's no perspective.
 */
function squareToQuad(corners: Corners): Matrix3 {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

/** a · b for 3 × 3 matrices: apply b first, then a. */
export function multiply(a: Matrix3, b: Matrix3): Matrix3 {
  const out: number[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) sum += a[row * 3 + k]! * b[k * 3 + col]!;
      out.push(sum);
    }
  }
  return out as unknown as Matrix3;
}

/**
 * The transform that undoes m, or null if there isn't one. Uses the
 * textbook formula: the "adjugate" matrix divided by the determinant.
 */
export function invert(m: Matrix3): Matrix3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const adjugate: Matrix3 = [
    A,
    -(b * i - c * h),
    b * f - c * e,
    B,
    a * i - c * g,
    -(a * f - c * d),
    C,
    -(a * h - b * g),
    a * e - b * d,
  ];
  return adjugate.map((value) => value / det) as unknown as Matrix3;
}

/**
 * The tape corners in the order that turns the floor `rotation` degrees
 * clockwise.
 *
 * The camera can end up mounted at any angle to the wall the game is
 * projected on. Calibration maps the first corner to the floor's top left,
 * the second to its top right, and so on round. So to turn the floor a
 * quarter clockwise, start from the corner that was bottom left: it is now
 * at the top left. Nothing else changes, so turning can never spoil a
 * calibration that worked.
 */
export function turnCorners(corners: Corners, rotation: FloorRotation): Corners {
  let turned = corners;
  for (let quarter = 0; quarter < rotation / 90; quarter++) {
    const [topLeft, topRight, bottomRight, bottomLeft] = turned;
    turned = [bottomLeft, topLeft, topRight, bottomRight];
  }
  return turned;
}
