/**
 * Where the floor goes on the screen.
 *
 * The projector shines the game's screen onto the floor. We draw the floor
 * rectangle as large as fits on the screen, centred, without stretching it:
 * a 4 × 3 m floor on a 16:9 screen gets dark bars at the sides. Then one
 * metre is the same number of pixels across and down, so circles stay round.
 * Lining the projected rectangle up with the tape is done with the
 * projector's own zoom and keystone controls.
 */
import type { FloorPoint, FloorSize } from "./calibration.ts";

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

/** The largest centred, unstretched fit of the floor on the screen. */
export function fitFloor(floor: FloorSize, screen: ScreenSize): FloorOnScreen {
  if (!(floor.width > 0 && floor.height > 0 && screen.width > 0 && screen.height > 0)) {
    return { scale: 0, left: 0, top: 0 };
  }
  const scale = Math.min(screen.width / floor.width, screen.height / floor.height);
  return {
    scale,
    left: (screen.width - floor.width * scale) / 2,
    top: (screen.height - floor.height * scale) / 2,
  };
}

/** A floor position (metres) as a screen position (pixels). */
export function floorToScreen(point: FloorPoint, fit: FloorOnScreen): ScreenPoint {
  return { x: fit.left + point.x * fit.scale, y: fit.top + point.y * fit.scale };
}
