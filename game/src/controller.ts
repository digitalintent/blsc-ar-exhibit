/**
 * The game's reaction to messages from the server, and what it reports back
 * in its status heartbeat. No Phaser here, so it can be tested.
 */
import type { StatusFields } from "@blsc/client";
import type { Message } from "@blsc/contract";
import { Attract } from "./attract.ts";
import { ExplainView } from "./explain.ts";
import type { Floor } from "./floor.ts";
import type { ModeSwitcher } from "./modes/switcher.ts";

/**
 * If no frame has been drawn for this long, the picture on the wall has
 * stopped: report it in status so staff see it on the panel.
 */
export const FROZEN_AFTER_SECONDS = 2;

/**
 * If no frame has been drawn for this long, reload the page (main.ts).
 *
 * Why this is needed: Phaser draws each frame from the browser's
 * requestAnimationFrame, and only asks for the next frame once the current
 * one has finished. If anything throws while a frame is being drawn (a bug
 * in a mode, say), the next frame is never asked for and the picture freezes
 * for good. The status heartbeat runs on its own timer, so it would keep
 * saying all is well, and the browser is still running, so the supervisor
 * wouldn't restart it. Reloading starts the game afresh; the error itself is
 * in the browser's log.
 */
export const RELOAD_AFTER_SECONDS = 5;

export class GameController {
  readonly floor: Floor;
  readonly modes: ModeSwitcher;
  /** When to show the attract screen (G-5, G-7). */
  readonly attract = new Attract();
  /** The how-it-works view (G-9). */
  readonly explain = new ExplainView();
  /** Why the latest calibration or floor size was refused, by which one it was. */
  private readonly problems = new Map<string, string>();
  /** When the last frame was drawn, in seconds. Undefined before the first one. */
  private lastFrameAt: number | undefined;

  constructor(floor: Floor, modes: ModeSwitcher) {
    this.floor = floor;
    this.modes = modes;
  }

  /** Act on one message from the server. `now` is in seconds. */
  handle(message: Message, now: number): void {
    switch (message.type) {
      case "detections":
        this.floor.update(message, now);
        this.explain.takeDetections(message, now);
        break;
      case "explain_frame":
        this.explain.takePicture(message, now);
        break;
      case "set_explain_view":
        this.explain.setEnabled(message.enabled);
        break;
      case "settings":
        this.checked("Floor size", this.floor.setSize(message.settings.floor));
        this.checked("Floor rotation", this.floor.setRotation(message.settings.floor_rotation));
        this.attract.setDelay(message.settings.attract_after_seconds);
        this.explain.setExplainRate(message.settings.explain_rate);
        break;
      case "set_calibration":
        this.checked("Calibration", this.floor.setCorners(message.corners));
        break;
      case "set_mode":
        // While attract is showing, this switches the mode underneath it.
        this.modes.switchTo(message.mode);
        break;
      case "reset_mode":
        this.modes.reset();
        break;
      default:
        // Other messages are for other components.
        break;
    }
  }

  /**
   * Call every frame, after the floor has moved its markers. Shows or hides
   * attract, and restarts the mode when a new group arrives after an empty
   * floor. `now` is in seconds.
   */
  tick(now: number): void {
    this.lastFrameAt = now;
    const people = this.floor.people(now).length;
    const action = this.attract.update(people, this.floor.isLive(now), now);
    if (action === "restart_mode") this.modes.reset();
  }

  /**
   * Browsers stop drawing pages that can't be seen (another tab in front, a
   * minimised window). That's on purpose, not a freeze, so call this while
   * the page is hidden to keep the clock from running out.
   */
  pageHidden(now: number): void {
    this.lastFrameAt = now;
  }

  /** True if no frame has been drawn for `seconds` (see RELOAD_AFTER_SECONDS). */
  stoppedDrawing(now: number, seconds: number): boolean {
    return this.lastFrameAt !== undefined && now - this.lastFrameAt > seconds;
  }

  /** The game's part of the status heartbeat (SPEC.md S-4, P-5). `now` is in seconds. */
  status(now: number = Date.now() / 1000): StatusFields {
    const problems = [...this.problems.values()];
    if (this.stoppedDrawing(now, FROZEN_AFTER_SECONDS)) {
      problems.unshift("The game has stopped drawing; reloading it.");
    }
    const status: StatusFields = {
      ok: problems.length === 0,
      modes: this.modes.modes.map(({ id, name, category, description }) => ({
        id,
        name,
        category,
        description,
      })),
      explain_view: this.explain.enabled,
    };
    if (this.modes.current) status.mode = this.modes.current;
    // The contract allows status messages up to 500 characters.
    if (problems.length > 0) status.message = problems.join(" ").slice(0, 500);
    return status;
  }

  private checked(what: string, result: { ok: true } | { ok: false; reason: string }): void {
    if (result.ok) {
      this.problems.delete(what);
      return;
    }
    const problem = `${what} refused, keeping the previous one: ${result.reason}`;
    this.problems.set(what, problem);
    console.warn(problem);
  }
}
