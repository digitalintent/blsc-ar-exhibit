/**
 * The red ring that says who picks the game (SPEC.md SH-5). It waits at its
 * spot until someone stands there, then follows them.
 *
 * The camera can't tell people apart, so the ring doesn't know who is
 * wearing it. Each frame it moves to whoever is nearest to where it was. If
 * nobody is close for a while, it goes back to its spot.
 */
import type { FloorPoint } from "../calibration.ts";
import { anyoneIn, type Circle } from "./dwell.ts";
import { RING_LOST_SECONDS } from "./timings.ts";

/** The farthest the ring looks for its wearer from its last position, in metres. */
export const RING_REACH_METRES = 0.5;

export class RedRing {
  /** Where the ring is being worn, or null while it waits at its spot. */
  position: FloorPoint | null = null;
  /** True while someone is actually there, not just missed for a moment. */
  hasWearer = false;
  private missingFor = 0;

  update(people: readonly FloorPoint[], spot: Circle, dt: number): void {
    const from = this.position;
    if (from === null) {
      // Someone at the spot picks it up: the nearest, if there are several.
      if (anyoneIn(people, spot)) this.wear(nearest(people, spot)!);
      return;
    }
    const wearer = nearest(people, from);
    if (wearer && distance(wearer, from) <= RING_REACH_METRES) {
      this.wear(wearer);
      return;
    }
    this.hasWearer = false;
    this.missingFor += dt;
    if (this.missingFor >= RING_LOST_SECONDS) this.position = null;
  }

  private wear(person: FloorPoint): void {
    this.position = { x: person.x, y: person.y };
    this.hasWearer = true;
    this.missingFor = 0;
  }
}

function nearest(people: readonly FloorPoint[], to: FloorPoint): FloorPoint | undefined {
  let best: FloorPoint | undefined;
  for (const person of people) {
    if (!best || distance(person, to) < distance(best, to)) best = person;
  }
  return best;
}

function distance(a: FloorPoint, b: FloorPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
