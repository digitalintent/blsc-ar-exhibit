/**
 * When the shell plays its sounds: everything around the games, plus the
 * timer and leaving, which are the same in every game. Each game's own sounds
 * are in its folder (`modes/<id>/sounds.ts`). No Phaser here, so it can be
 * tested.
 *
 * Attract, a lost camera and staff actions are silent on purpose.
 */
import type { GameController } from "../controller.ts";
import { FollowingSound } from "../sounds/follow.ts";
import { INTRO_SOUNDS } from "../sounds/picks.ts";
import type { SoundPlayer } from "../sounds/player.ts";
import type { ShellState } from "./state.ts";
import { DWELL_SECONDS } from "./timings.ts";

/** The timer's last seconds, which the "hurry" sound lasts. */
export const HURRY_SECONDS = 5;
/** Lets "hello" or "chosen" finish before the game's intro sound. */
export const INTRO_DELAY_SECONDS = 1;
/** Lets the last round's own sound be heard first. */
export const WELL_DONE_DELAY_SECONDS = 0.5;
/** Today's top spot comes as "well done" fades away. */
export const TOP_SPOT_DELAY_SECONDS = WELL_DONE_DELAY_SECONDS + 2.6;

export class ShellSounds {
  private readonly controller: GameController;
  private readonly player: SoundPlayer;
  private readonly filling: FollowingSound;
  private readonly hurry: FollowingSound;
  private was: ShellState;
  private wasLeaving = false;
  private ringWasWorn = false;

  constructor(controller: GameController, player: SoundPlayer) {
    this.controller = controller;
    this.player = player;
    this.was = controller.shell.state;
    this.filling = new FollowingSound(player, "filling", DWELL_SECONDS);
    this.hurry = new FollowingSound(player, "hurry", HURRY_SECONDS);
  }

  /** Call every frame, after the controller's `tick`. */
  update(now: number, dt: number): void {
    const { shell } = this.controller;
    const from = this.was;
    this.was = shell.state;
    if (shell.state !== from) this.stateChanged(from, shell.state, now);
    this.filling.update(this.fullestCircle() * DWELL_SECONDS, dt);
    this.hurry.update(this.hurrySeconds(), dt);
    this.updateRing();
    this.updateLeaving(from);
  }

  private stateChanged(from: ShellState, to: ShellState, now: number): void {
    // Carrying on after a lost camera isn't something a visitor did.
    if (from === "camera_lost" || to === "camera_lost") return;
    const { shell, floor } = this.controller;
    // Staff can start a game on an empty floor. Then there's nobody to greet.
    if (from === "attract" && floor.people(now).length > 0) this.player.play("hello");
    if (this.wasChosen(from)) this.player.play("chosen");

    const intro = shell.mode === null ? undefined : INTRO_SOUNDS[shell.mode];
    if (to === "intro" && intro) this.player.play(intro, { delay: INTRO_DELAY_SECONDS });
    if (to === "wrap_up") {
      this.player.play("wellDone", { delay: WELL_DONE_DELAY_SECONDS });
      if (this.isTopSpot()) this.player.play("topSpot", { delay: TOP_SPOT_DELAY_SECONDS });
    }
  }

  /** Whether we left this state because someone filled a circle, not because time ran out. */
  private wasChosen(from: ShellState): boolean {
    const { shell, tutorial, lobby } = this.controller;
    if (from === "tutorial") return tutorial.practice.progress >= 1 || tutorial.skip.progress >= 1;
    return from === "lobby" && shell.mode !== null && lobby.progress(shell.mode) >= 1;
  }

  private isTopSpot(): boolean {
    const { shell, entry, best } = this.controller;
    if (shell.mode === null || entry === null) return false;
    return best.board(shell.mode, entry)[0]?.team === entry.team;
  }

  /** How full the fullest circle on the floor is, 0 to 1. */
  private fullestCircle(): number {
    const { shell, tutorial, lobby, lobbyModes } = this.controller;
    if (shell.state === "tutorial") {
      return Math.max(tutorial.practice.progress, tutorial.skip.progress);
    }
    if (shell.state !== "lobby") return 0;
    return Math.max(0, ...lobbyModes.map((mode) => lobby.progress(mode.id)));
  }

  /** How far into the timer's last seconds we are. */
  private hurrySeconds(): number {
    const { shell, report } = this.controller;
    if (shell.state !== "playing" || !report.time || report.celebrating) return 0;
    return Math.max(HURRY_SECONDS - report.time.left, 0);
  }

  private updateRing(): void {
    const { shell, lobby } = this.controller;
    const worn = shell.state === "lobby" && lobby.ring.position !== null;
    if (worn && !this.ringWasWorn) this.player.play("chooser");
    this.ringWasWorn = worn;
  }

  /** Everyone has left the game, or someone came back to it (SH-8). */
  private updateLeaving(from: ShellState): void {
    const { shell } = this.controller;
    const leaving = shell.leavingIn !== null;
    if (leaving && !this.wasLeaving) this.player.play("comeBack");
    if (!leaving && this.wasLeaving) {
      this.player.stop("comeBack");
      if (from === "playing" && shell.state === "playing") this.player.play("carryOn");
    }
    this.wasLeaving = leaving;
  }
}
