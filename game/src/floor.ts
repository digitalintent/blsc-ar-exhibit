/**
 * What the game currently knows about people on the floor.
 *
 * Detections arrive at whatever rate vision manages (SPEC.md C-5) and have no
 * identity between messages. This keeps the latest set, and forgets it when
 * detections stop arriving, so a vision disconnect shows an empty floor
 * rather than people frozen in place (SPEC.md G-7).
 */
import type { Detection, Detections } from "@blsc/contract";

/** After this long without a detections message, treat the floor as unknown. */
export const STALE_AFTER_SECONDS = 1;

export interface ScreenPoint {
  x: number;
  y: number;
}

export class Floor {
  private people: Detection[] = [];
  private receivedAt = -Infinity;

  /** Store the people from a detections message. `now` is in seconds. */
  update(message: Detections, now: number): void {
    this.people = message.detections.filter((d) => d.kind === "person");
    this.receivedAt = now;
  }

  /** True if detections have arrived recently. */
  isLive(now: number): boolean {
    return now - this.receivedAt <= STALE_AFTER_SECONDS;
  }

  /**
   * People's positions on a screen of the given size.
   *
   * WALKING SKELETON: this stretches the camera image over the screen. Real
   * floor positions come from calibration (SPEC.md G-1), which replaces this.
   */
  peopleOnScreen(width: number, height: number, now: number): ScreenPoint[] {
    if (!this.isLive(now)) return [];
    return this.people.map((person) => ({ x: person.x * width, y: person.y * height }));
  }
}
