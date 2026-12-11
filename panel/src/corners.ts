/**
 * Geometry for the corner preview (SPEC.md P-4): where to draw the four
 * corners vision found, and how to show the latest explain image behind them.
 *
 * Corners are normalized camera coordinates (0 to 1, origin top left). The
 * preview scales them to a box with the camera frame's shape.
 */
import type { Corners, ExplainFrame, FrameSize } from "@blsc/contract";

/** The preview's shape when no explain frame says otherwise: a 16:9 camera. */
export const DEFAULT_FRAME: FrameSize = [1280, 720];

/** Preview width in SVG units; the height follows the frame's shape. */
const PREVIEW_WIDTH = 320;

export const CORNER_NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"] as const;

export interface PreviewPoint {
  name: string;
  x: number;
  y: number;
}

export interface Preview {
  width: number;
  height: number;
  points: PreviewPoint[];
  /** The quadrilateral for an SVG polygon's `points` attribute. */
  polygon: string;
}

export function cornerPreview(corners: Corners, frame: FrameSize = DEFAULT_FRAME): Preview {
  const width = PREVIEW_WIDTH;
  const height = Math.round((PREVIEW_WIDTH * frame[1]) / frame[0]);
  const points = corners.map(([x, y], i) => ({
    name: CORNER_NAMES[i]!,
    x: round(x * width),
    y: round(y * height),
  }));
  return {
    width,
    height,
    points,
    polygon: points.map((p) => `${p.x},${p.y}`).join(" "),
  };
}

/** Corners as text, e.g. "Top left: 12%, 8%", for staff who can't see the drawing well. */
export function describeCorners(corners: Corners): string[] {
  return corners.map(
    ([x, y], i) => `${CORNER_NAMES[i]}: ${Math.round(x * 100)}%, ${Math.round(y * 100)}%`,
  );
}

/**
 * The explain frame as a data URL for an <img> or SVG <image>. A data URL
 * with an image type can't run code, and checking the base64 alphabet makes
 * sure nothing else is smuggled into the URL. Returns undefined if invalid.
 */
export function explainImageUrl(frame: ExplainFrame): string | undefined {
  if (frame.format !== "jpeg") return undefined;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(frame.image)) return undefined;
  return `data:image/jpeg;base64,${frame.image}`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
