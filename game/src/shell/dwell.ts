/**
 * Dwell: choosing something by standing in a circle until its ring fills
 * (SPEC.md SH-4). The tutorial, the lobby and the finish spot all use this.
 *
 * If the camera misses someone for a moment, the ring drains back at the
 * speed it filled instead of starting again from nothing.
 */
import type { FloorPoint } from "../calibration.ts";
import { DWELL_SECONDS } from "./timings.ts";

/** A circle on the floor, in metres. */
export interface Circle extends FloorPoint {
  radius: number;
}

export function isIn(person: FloorPoint, circle: Circle): boolean {
  return Math.hypot(person.x - circle.x, person.y - circle.y) <= circle.radius;
}

export function anyoneIn(people: readonly FloorPoint[], circle: Circle): boolean {
  return people.some((person) => isIn(person, circle));
}

export class Dwell {
  /** How full the ring is, 0 to 1. */
  progress = 0;
  private readonly seconds: number;

  constructor(seconds = DWELL_SECONDS) {
    this.seconds = seconds;
  }

  /** Call every frame. Returns true while the ring is full. */
  update(occupied: boolean, dt: number): boolean {
    const change = (occupied ? dt : -dt) / this.seconds;
    this.progress = Math.min(Math.max(this.progress + change, 0), 1);
    return this.progress >= 1;
  }
}
