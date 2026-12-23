/**
 * Turning floor positions (metres) into screen positions (pixels).
 *
 * The wall shows the floor from above. One metre is the same number of
 * pixels across and down, so circles stay round. Where the floor goes on the
 * screen, and how big, is decided in `shell/layout.ts`.
 */
import type { FloorPoint } from "./calibration.ts";

export interface ScreenSize {
  width: number;
  height: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/** How the floor sits on the screen. */
export interface FloorOnScreen {
  /** Pixels per metre. */
  scale: number;
  /** Screen position of the floor's top left corner, in pixels. */
  left: number;
  top: number;
}

/** A floor position (metres) as a screen position (pixels). */
export function floorToScreen(point: FloorPoint, fit: FloorOnScreen): ScreenPoint {
  return { x: fit.left + point.x * fit.scale, y: fit.top + point.y * fit.scale };
}
