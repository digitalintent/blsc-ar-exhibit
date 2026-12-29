/** When States of matter plays its sounds. No Phaser here, so it can be tested. */
import { FollowingSound } from "../../sounds/follow.ts";
import type { SoundPlayer } from "../../sounds/player.ts";
import { HOLD_SECONDS } from "./challenge.ts";
import type { MatterState, StatesOfMatterLogic } from "./mode.ts";

/** Each state stays quiet this long after sounding, so a group on the line doesn't stutter. */
export const STATE_COOLDOWN_SECONDS = 3;

export class StatesOfMatterSounds {
  private readonly player: SoundPlayer;
  private readonly holding: FollowingSound;
  private time = 0;
  private stateChanges = 0;
  private readonly soundedAt = new Map<MatterState, number>();
  /** The target being played for, or null between rounds. */
  private target: MatterState | null = null;
  private roundsDone = 0;

  constructor(player: SoundPlayer) {
    this.player = player;
    this.holding = new FollowingSound(player, "holding", HOLD_SECONDS);
  }

  /** Call every frame, after the logic's `update`. */
  update(logic: StatesOfMatterLogic, dt: number): void {
    this.time += dt;
    const { challenge, state, presence } = logic;

    if (logic.stateChanges !== this.stateChanges) {
      this.stateChanges = logic.stateChanges;
      // Without a group it drifts back to a gas by itself. Nobody did that.
      if (presence === "group") this.playState(state);
    }

    const target = challenge.phase === "round" ? challenge.target : null;
    if (target !== null && target !== this.target) this.player.play("newTarget");
    this.target = target;

    const inTarget = presence === "group" && state === target;
    this.holding.update(inTarget ? logic.timeInState : 0, dt);

    if (challenge.results.length > this.roundsDone) {
      this.roundsDone = challenge.results.length;
      this.player.play(challenge.results.at(-1)!.made ? "roundMade" : "soClose");
    }
  }

  private playState(state: MatterState): void {
    const last = this.soundedAt.get(state) ?? -Infinity;
    if (this.time - last < STATE_COOLDOWN_SECONDS) return;
    this.player.play(state);
    this.soundedAt.set(state, this.time);
  }
}
