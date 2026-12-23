/**
 * The tutorial's rules (SPEC.md SH-3): one circle to stand in, and a smaller
 * one to skip. Anyone can fill either for the whole group. The time limit is
 * in `state.ts`.
 */
import type { FloorPoint, FloorSize } from "../calibration.ts";
import { anyoneIn, Dwell, type Circle } from "./dwell.ts";

export const TUTORIAL_RADIUS_METRES = 0.35;
export const SKIP_RADIUS_METRES = 0.19;

export class Tutorial {
  readonly practice = new Dwell();
  readonly skip = new Dwell();

  /** Call every frame with the people inside the tape. Returns true once the group is done. */
  update(people: readonly FloorPoint[], floor: FloorSize, dt: number): boolean {
    const circles = tutorialCircles(floor);
    const practised = this.practice.update(anyoneIn(people, circles.practice), dt);
    const skipped = this.skip.update(anyoneIn(people, circles.skip), dt);
    return practised || skipped;
  }
}

/** Top right to practise and bottom left to skip, so there's room between to walk. */
export function tutorialCircles(floor: FloorSize): { practice: Circle; skip: Circle } {
  return {
    practice: { x: floor.width * 0.74, y: floor.height * 0.34, radius: TUTORIAL_RADIUS_METRES },
    skip: { x: floor.width * 0.16, y: floor.height * 0.8, radius: SKIP_RADIUS_METRES },
  };
}
