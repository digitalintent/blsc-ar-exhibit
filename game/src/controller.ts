/**
 * The game's reaction to messages from the server, and what it reports back
 * in its status heartbeat. No Phaser here, so it can be tested.
 */
import type { StatusFields } from "@blsc/client";
import type { Message } from "@blsc/contract";
import type { Floor } from "./floor.ts";
import type { ModeSwitcher } from "./modes/switcher.ts";

export class GameController {
  readonly floor: Floor;
  readonly modes: ModeSwitcher;
  /** Why the latest calibration or floor size was refused, by which one it was. */
  private readonly problems = new Map<string, string>();

  constructor(floor: Floor, modes: ModeSwitcher) {
    this.floor = floor;
    this.modes = modes;
  }

  /** Act on one message from the server. `now` is in seconds. */
  handle(message: Message, now: number): void {
    switch (message.type) {
      case "detections":
        this.floor.update(message, now);
        break;
      case "settings":
        this.checked("Floor size", this.floor.setSize(message.settings.floor));
        break;
      case "set_calibration":
        this.checked("Calibration", this.floor.setCorners(message.corners));
        break;
      case "set_mode":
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

  /** The game's part of the status heartbeat (SPEC.md S-4, P-5). */
  status(): StatusFields {
    const status: StatusFields = {
      ok: this.problems.size === 0,
      modes: this.modes.modes.map(({ id, name, category, description }) => ({
        id,
        name,
        category,
        description,
      })),
      // The how-it-works view (G-9) isn't built yet, so it's never showing.
      explain_view: false,
    };
    if (this.modes.current) status.mode = this.modes.current;
    // The contract allows status messages up to 500 characters.
    if (this.problems.size > 0)
      status.message = [...this.problems.values()].join(" ").slice(0, 500);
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
