/**
 * Geometry for the corner preview (SPEC.md P-4): where to draw the four
 * corners vision found, and how to show the latest explain image behind them.
 *
 * Corners are normalized camera coordinates (0 to 1, origin top left). The
 * preview scales them to a box with the camera frame's shape.
 */
import type { Corners, ExplainFrame, FrameSize, MessageOf } from "@blsc/contract";

/** A patch of tape vision saw when it couldn't find all four corners. */
export type TapeMark = NonNullable<MessageOf<"corners_result">["marks"]>[number];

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
  const { width, height } = previewSize(frame);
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
export function describeCorners(corners: Corners | []): string[] {
  return corners.map(
    ([x, y], i) => `${CORNER_NAMES[i]}: ${Math.round(x * 100)}%, ${Math.round(y * 100)}%`,
  );
}

export interface Flag {
  /** Matches the number in `describeMarks`. */
  label: string;
  kind: TapeMark["kind"];
  x: number;
  y: number;
}

/** Where to draw a numbered flag for each patch of tape. */
export function markFlags(marks: readonly TapeMark[], frame: FrameSize = DEFAULT_FRAME): Flag[] {
  const { width, height } = previewSize(frame);
  return marks.map(({ x, y, kind }, i) => ({
    label: String(i + 1),
    kind,
    x: round(x * width),
    y: round(y * height),
  }));
}

const MARK_MEANINGS: Record<TapeMark["kind"], string> = {
  corner: "corner found",
  unclear: "not a clear L: make both arms longer (about 30 cm), or it may be covered or not tape",
  small: "too small: use wider or longer tape",
};

/** Each flag in words, e.g. "1. Top left of the picture: corner found". */
export function describeMarks(marks: readonly TapeMark[]): string[] {
  return marks.map(
    ({ x, y, kind }, i) =>
      `${i + 1}. ${placeInPicture(x, y)} of the picture: ${MARK_MEANINGS[kind]}`,
  );
}

/** "Top left", "Bottom", "Middle" and so on. The middle is narrow, as far corners can look close together. */
function placeInPicture(x: number, y: number): string {
  const across = x < 0.45 ? "left" : x > 0.55 ? "right" : "";
  const down = y < 0.4 ? "top" : y > 0.6 ? "bottom" : "";
  const place = [down, across].filter(Boolean).join(" ") || "middle";
  return place[0]!.toUpperCase() + place.slice(1);
}

/** The preview box: PREVIEW_WIDTH wide, with the camera frame's shape. */
export function previewSize(frame: FrameSize): { width: number; height: number } {
  return { width: PREVIEW_WIDTH, height: Math.round((PREVIEW_WIDTH * frame[1]) / frame[0]) };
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
