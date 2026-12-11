/**
 * When to show the attract screen (SPEC.md G-5, G-7). No Phaser here, so the
 * timing can be tested.
 *
 * The attract screen invites people onto the floor. It shows when:
 *   - nobody has been on the floor for `attract_after_seconds` (a setting
 *     staff can change at any time), or
 *   - vision has stopped sending detections (the camera is lost). Then it
 *     also says "Waiting for the camera…".
 *
 * It goes away once someone has been on the floor for STEP_ON_SECONDS while
 * vision is live. That short wait stops a one-frame false detection, or
 * someone brushing the edge of the floor, from flashing the game up and
 * then making everyone wait the whole timeout for attract to come back.
 *
 * The active mode keeps running underneath, so modes never need to know
 * about attract. When attract ends after an empty floor, the game restarts
 * the mode so each new group gets a fresh game. After a camera dropout with
 * people still playing, the mode just carries on.
 */
import { DEFAULT_SETTINGS } from "@blsc/contract";

/** Someone must be on the floor this long (seconds) to leave attract. */
export const STEP_ON_SECONDS = 0.5;

/** What the game should do after an update. */
export type AttractAction = "none" | "restart_mode";

export class Attract {
  /** True while the attract screen should be showing. */
  showing = true;
  /** True while vision is disconnected: attract adds "Waiting for the camera…". */
  waitingForCamera = true;

  private afterSeconds: number = DEFAULT_SETTINGS.attract_after_seconds;
  /** When the floor last became empty, or null while someone is on it. */
  private emptySince: number | null = null;
  /** When someone last stepped onto an empty floor, or null while it's empty. */
  private occupiedSince: number | null = null;
  /** True once attract has shown because the floor was empty. */
  private wasIdle = false;

  /** Change the timeout (from settings). Applies straight away. */
  setDelay(seconds: number): void {
    if (Number.isFinite(seconds) && seconds > 0) this.afterSeconds = seconds;
  }

  /**
   * Call every frame.
   *
   * @param people How many people are on the floor now.
   * @param visionLive Whether detections are arriving.
   * @param now The time in seconds.
   * @returns "restart_mode" at the moment attract ends after an empty floor.
   */
  update(people: number, visionLive: boolean, now: number): AttractAction {
    this.waitingForCamera = !visionLive;

    if (!visionLive) {
      // Nothing is known about the floor: invite people and wait. Start
      // counting afresh when the camera comes back.
      this.showing = true;
      this.emptySince = null;
      this.occupiedSince = null;
      return "none";
    }

    if (people === 0) {
      this.occupiedSince = null;
      this.emptySince ??= now;
      if (now - this.emptySince >= this.afterSeconds) {
        // Also counts if attract was already up for the camera: the floor has
        // been empty long enough that whoever comes next is a new group.
        this.showing = true;
        this.wasIdle = true;
      }
      return "none";
    }

    this.emptySince = null;
    this.occupiedSince ??= now;
    if (this.showing && now - this.occupiedSince >= STEP_ON_SECONDS) {
      this.showing = false;
      const restart = this.wasIdle;
      this.wasIdle = false;
      return restart ? "restart_mode" : "none";
    }
    return "none";
  }
}
