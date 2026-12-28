/**
 * Turning vision's small picture into silhouettes laid over the floor.
 *
 * Under the default live image setting (`mask`, SPEC.md PR-4) the picture is
 * white shapes on black, with a green ring drawn on each person. Here we:
 *
 *   1. look up, for each point on the floor, where it is in the camera's
 *      picture, so shapes line up with the floor on the wall however the
 *      camera is turned or tilted, and
 *   2. keep what's white, and fill in the green rings.
 *
 * Under `raw` or `blurred`, staff have chosen to show the camera picture, so it
 * is laid over the floor as it is. No Phaser here, so it can be tested.
 */
import { applyMatrix, type FloorSize, type Matrix3 } from "../../calibration.ts";

/** Pixels, four numbers each (red, green, blue, alpha), row by row. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A pixel is white or black if every colour is above or below these. JPEG blurs edges a little. */
const WHITE_ABOVE = 140;
const BLACK_BELOW = 90;
/** How far to look past a ring's line, in pixels, to see what's under it. */
const RING_REACH = 4;
/** Less than this share of white is noise, not people. */
const SMALLEST_SHARE = 0.001;

export type Style = "silhouette" | "camera";

/**
 * Fill `out` with the floor as the camera sees it. White shapes are opaque and
 * everything else is see-through. Returns whether there is anything to see.
 */
export function layOverFloor(
  picture: Pixels,
  out: Pixels,
  floor: FloorSize,
  toImage: Matrix3,
  style: Style,
): boolean {
  let marked = 0;
  for (let row = 0; row < out.height; row += 1) {
    for (let column = 0; column < out.width; column += 1) {
      const to = (row * out.width + column) * 4;
      const at = applyMatrix(
        toImage,
        ((column + 0.5) / out.width) * floor.width,
        ((row + 0.5) / out.height) * floor.height,
      );
      const x = at ? Math.floor(at[0] * picture.width) : -1;
      const y = at ? Math.floor(at[1] * picture.height) : -1;
      const inside = x >= 0 && y >= 0 && x < picture.width && y < picture.height;
      if (inside && style === "camera") {
        const from = (y * picture.width + x) * 4;
        for (let i = 0; i < 3; i += 1) out.data[to + i] = picture.data[from + i]!;
        out.data[to + 3] = 255;
        marked += 1;
        continue;
      }
      const shape = inside && isShape(picture, x, y);
      out.data.fill(255, to, to + 3);
      out.data[to + 3] = shape ? 255 : 0;
      if (shape) marked += 1;
    }
  }
  return marked > out.width * out.height * SMALLEST_SHARE;
}

function isShape(picture: Pixels, x: number, y: number): boolean {
  const here = shade(picture, x, y);
  if (here !== "ring") return here === "white";
  // Under a ring: go by what's on either side of its line.
  let white = 0;
  let black = 0;
  for (const [dx, dy] of [
    [RING_REACH, 0],
    [-RING_REACH, 0],
    [0, RING_REACH],
    [0, -RING_REACH],
  ] as const) {
    const near = shade(picture, x + dx, y + dy);
    if (near === "white") white += 1;
    if (near === "black") black += 1;
  }
  return white > black;
}

function shade(picture: Pixels, x: number, y: number): "white" | "black" | "ring" {
  if (x < 0 || y < 0 || x >= picture.width || y >= picture.height) return "black";
  const at = (y * picture.width + x) * 4;
  const [red, green, blue] = [picture.data[at]!, picture.data[at + 1]!, picture.data[at + 2]!];
  if (Math.min(red, green, blue) > WHITE_ABOVE) return "white";
  return Math.max(red, green, blue) < BLACK_BELOW ? "black" : "ring";
}
