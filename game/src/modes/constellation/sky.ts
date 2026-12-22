/**
 * Real constellations for the Constellation mode: the data, and the maths to
 * lay part of one out on the floor. No Phaser here, so it can be tested.
 *
 * `sky.json` is made by `game/scripts/build-sky.mjs` from Olaf Frohn's
 * d3-celestial data (BSD-3-Clause, see `SKY-DATA-LICENSE.md`). Each
 * constellation has its stars (right ascension and declination in degrees,
 * and magnitude: smaller is brighter), the lines that join them, and the
 * brighter stars around it.
 *
 * FROM SKY TO FLOOR
 *
 * Stars are projected onto a flat sky chart centred on the constellation
 * (a gnomonic projection: straight lines on the sky stay straight). The
 * chart is drawn as we see the sky looking up: north at the top and east on
 * the left. Then a part of the constellation is scaled up to fill the floor.
 * One `SkyView` (a scale and an offset) turns chart positions into floor
 * metres, so the same maths draws the zoomed-out view after a win.
 */
import type { FloorPoint, FloorSize } from "../api.ts";
import skyData from "./sky.json";

/** A star in the sky: right ascension and declination in degrees, and magnitude. */
export type SkyStar = readonly [ra: number, dec: number, magnitude: number];

export interface Constellation {
  /** IAU abbreviation, such as "UMa". */
  id: string;
  /** Latin name, such as "Ursa Major". */
  name: string;
  /** What it means, such as "the Great Bear". */
  meaning: string;
  /** The stars the lines join. */
  stars: readonly SkyStar[];
  /** Lines between stars, as pairs of indexes into `stars`. */
  lines: readonly (readonly [number, number])[];
  /** Brighter stars around it, not part of the figure. */
  field: readonly SkyStar[];
}

export const CONSTELLATIONS: readonly Constellation[] = skyData as unknown as Constellation[];

/** A position on the flat sky chart (unitless, about 1 per 57°). */
export interface ChartPoint {
  x: number;
  y: number;
}

/** Turns chart positions into floor metres: floor = chart × scale + offset. */
export interface SkyView {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function chartToFloor(point: ChartPoint, view: SkyView): FloorPoint {
  return { x: point.x * view.scale + view.offsetX, y: point.y * view.scale + view.offsetY };
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Where a constellation's chart is centred: the average direction of its stars. */
export function chartCentre(constellation: Constellation): { ra: number; dec: number } {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const [ra, dec] of constellation.stars) {
    x += Math.cos(toRadians(dec)) * Math.cos(toRadians(ra));
    y += Math.cos(toRadians(dec)) * Math.sin(toRadians(ra));
    z += Math.sin(toRadians(dec));
  }
  return {
    ra: (Math.atan2(y, x) * 180) / Math.PI,
    dec: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI,
  };
}

/**
 * A star's position on the chart centred at `centre`. North is up (smaller
 * y) and east is left (smaller x), as the sky looks from the ground.
 */
export function toChart(star: SkyStar, centre: { ra: number; dec: number }): ChartPoint {
  const dec0 = toRadians(centre.dec);
  const dec = toRadians(star[1]);
  const dRa = toRadians(star[0] - centre.ra);
  const cosC = Math.sin(dec0) * Math.sin(dec) + Math.cos(dec0) * Math.cos(dec) * Math.cos(dRa);
  const east = (Math.cos(dec) * Math.sin(dRa)) / cosC;
  const north =
    (Math.cos(dec0) * Math.sin(dec) - Math.sin(dec0) * Math.cos(dec) * Math.cos(dRa)) / cosC;
  return { x: -east, y: -north };
}

/** Every star of a constellation on its own chart, in the same order as `stars`. */
export function chartOf(constellation: Constellation): ChartPoint[] {
  const centre = chartCentre(constellation);
  return constellation.stars.map((star) => toChart(star, centre));
}

/** Each star's neighbours along the constellation's lines. */
function neighbours(constellation: Constellation): number[][] {
  const next: number[][] = constellation.stars.map(() => []);
  for (const [a, b] of constellation.lines) {
    next[a]!.push(b);
    next[b]!.push(a);
  }
  return next;
}

/**
 * `count` stars of the constellation that are joined to each other by its
 * lines, grown outwards from a random star, so the part on the floor is one
 * piece of the real figure. Returns fewer if the piece it started in is
 * smaller than `count`.
 */
export function connectedPart(
  constellation: Constellation,
  count: number,
  random: () => number,
): number[] {
  const next = neighbours(constellation);
  const total = constellation.stars.length;
  const chosen = [Math.min(Math.floor(random() * total), total - 1)];
  while (chosen.length < count) {
    const edge = [...new Set(chosen.flatMap((star) => next[star]!))].filter(
      (star) => !chosen.includes(star),
    );
    if (edge.length === 0) break;
    chosen.push(edge[Math.min(Math.floor(random() * edge.length), edge.length - 1)]!);
  }
  return chosen;
}

/** Lines of the constellation with both ends in `part`, as indexes into `part`. */
export function linesWithin(
  constellation: Constellation,
  part: readonly number[],
): [number, number][] {
  const lines: [number, number][] = [];
  for (const [a, b] of constellation.lines) {
    const i = part.indexOf(a);
    const j = part.indexOf(b);
    if (i >= 0 && j >= 0) lines.push([i, j]);
  }
  return lines;
}

/**
 * The view that fits these chart points into the box, as large as fits
 * without stretching, centred. `null` if the points don't span any width
 * or height (one star), as any size would fit.
 */
export function fitView(
  points: readonly ChartPoint[],
  box: { left: number; top: number; width: number; height: number },
): SkyView | null {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  const scales = [
    spanX > 1e-9 ? box.width / spanX : Infinity,
    spanY > 1e-9 ? box.height / spanY : Infinity,
  ];
  const scale = Math.min(...scales);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  return {
    scale,
    offsetX: box.left + (box.width - spanX * scale) / 2 - minX * scale,
    offsetY: box.top + (box.height - spanY * scale) / 2 - minY * scale,
  };
}

/**
 * Where the whole constellation goes after a win: the floor's upper middle,
 * leaving room for its name underneath. Fractions of the floor.
 */
export const WHOLE_VIEW_BOX = { left: 0.15, top: 0.06, width: 0.7, height: 0.64 } as const;

/** The view that shows the whole constellation, in `WHOLE_VIEW_BOX`. */
export function wholeView(constellation: Constellation, floor: FloorSize): SkyView {
  const box = {
    left: floor.width * WHOLE_VIEW_BOX.left,
    top: floor.height * WHOLE_VIEW_BOX.top,
    width: floor.width * WHOLE_VIEW_BOX.width,
    height: floor.height * WHOLE_VIEW_BOX.height,
  };
  return fitView(chartOf(constellation), box) ?? { scale: 1, offsetX: box.left, offsetY: box.top };
}

export function distance(a: FloorPoint, b: FloorPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
