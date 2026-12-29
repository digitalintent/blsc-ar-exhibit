/**
 * When the games made of real constellations play their sounds: Constellation
 * and Star hop. No Phaser here, so it can be tested.
 */
import { FollowingSound } from "../../sounds/follow.ts";
import type { SoundPlayer } from "../../sounds/player.ts";
import { HOLD_SECONDS, type SkyGame } from "./mode.ts";

/**
 * "Star lit" is one recording of five bells, this many seconds apart
 * (game/sounds/14-star-lit/glass-notes.strudel). Each star gets its own bell,
 * so lighting them all builds a chord. With more than five, they repeat.
 */
export const NOTES = 5;
export const NOTE_SECONDS = 4;
/** A star stays quiet this long after sounding, so a wobble on its edge doesn't stutter. */
export const STAR_COOLDOWN_SECONDS = 2;

export class SkySounds {
  private readonly player: SoundPlayer;
  private readonly hold: FollowingSound;
  private time = 0;
  private celebrating = false;
  /** The stars on the floor last frame. A new constellation is a new list. */
  private stars: SkyGame["stars"] = [];
  private wasLit: boolean[] = [];
  private soundedAt: number[] = [];

  constructor(player: SoundPlayer) {
    this.player = player;
    this.hold = new FollowingSound(player, "hold", HOLD_SECONDS);
  }

  /** Call every frame, after the logic's `update`. */
  update(logic: SkyGame, dt: number): void {
    this.time += dt;
    if (logic.stars !== this.stars) {
      this.stars = logic.stars;
      this.wasLit = [];
      this.soundedAt = [];
      this.player.play("newStars");
    }
    // Stars don't light up while the finished constellation is showing.
    if (!this.celebrating) this.updateStars(logic);
    this.hold.update(logic.holdSeconds ?? 0, dt);

    const celebrating = logic.phase === "celebrating";
    if (celebrating && !this.celebrating) this.player.play("complete");
    this.celebrating = celebrating;
  }

  private updateStars(logic: SkyGame): void {
    logic.stars.forEach((_star, i) => {
      const lit = logic.isLit(i);
      const rested = this.time - (this.soundedAt[i] ?? -Infinity) >= STAR_COOLDOWN_SECONDS;
      if (lit && !this.wasLit[i] && rested) {
        this.player.play("starLit", { from: (i % NOTES) * NOTE_SECONDS, length: NOTE_SECONDS });
        this.soundedAt[i] = this.time;
      }
      this.wasLit[i] = lit;
    });
  }
}
