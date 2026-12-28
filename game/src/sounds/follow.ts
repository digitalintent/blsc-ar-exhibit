/**
 * A sound that goes along with something filling up: a ring, a hold or the
 * last seconds of a timer. If that stops, so does the sound. If it carries on
 * from halfway, the sound does too, from the same place.
 */
import type { SoundName } from "./picks.ts";
import type { SoundPlayer } from "./player.ts";

/** Keep playing through a pause this short, such as the camera missing someone. */
export const STALL_SECONDS = 0.15;
/** Falling back further than this in one frame means it started again. */
const JUMP_SECONDS = 0.3;
/** This close to the end counts as finished, so the last note rings out. */
const NEARLY_SECONDS = 0.2;

export class FollowingSound {
  private readonly player: SoundPlayer;
  private readonly name: SoundName;
  private readonly length: number;
  private at = 0;
  private stalledFor = 0;
  private sounding = false;

  /** @param length How long the thing takes to fill, in seconds. */
  constructor(player: SoundPlayer, name: SoundName, length: number) {
    this.player = player;
    this.name = name;
    this.length = length;
  }

  /** Call every frame. `seconds` is how far it has got, or 0 when it isn't happening. */
  update(seconds: number, dt: number): void {
    const before = this.at;
    this.at = Math.min(seconds, this.length);

    if (this.sounding) {
      this.stalledFor = this.at > before ? 0 : this.stalledFor + dt;
      const over = this.stalledFor >= STALL_SECONDS || before - this.at > JUMP_SECONDS;
      if (!over) return;
      if (before < this.length - NEARLY_SECONDS) this.player.stop(this.name);
      this.sounding = false;
    } else if (this.at > before && this.at < this.length) {
      this.player.play(this.name, { from: before });
      this.sounding = true;
      this.stalledFor = 0;
    }
  }
}
