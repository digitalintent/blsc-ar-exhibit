/**
 * The finish spot (SPEC.md SH-8): a circle in the bottom right corner of the
 * floor that ends the game when someone stands in it for a while.
 */
import type { FloorSize } from "../calibration.ts";
import type { Circle } from "./dwell.ts";

/** How big it looks. Standing a little outside it still counts. */
export const FINISH_DRAWN_METRES = 0.18;
const FINISH_REACH_METRES = 0.3;
/** From its middle to the right and bottom edges. */
const FINISH_FROM_EDGES_METRES = 0.25;

/** The area where standing counts, which modes keep their targets out of. */
export function finishSpotOn(floor: FloorSize): Circle {
  return {
    x: floor.width - FINISH_FROM_EDGES_METRES,
    y: floor.height - FINISH_FROM_EDGES_METRES,
    radius: FINISH_REACH_METRES,
  };
}
