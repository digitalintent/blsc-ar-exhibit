/**
 * The States of matter challenge (SPEC.md M-3): "Become a solid!" and a
 * countdown, five times over. The sooner the group gets there and holds it,
 * the more points.
 *
 * This file has the rounds, the clock and the points. What state the group
 * is in comes from `mode.ts`. No Phaser here, so it can be tested.
 */
import type { MatterState, Presence } from "./mode.ts";

export const ROUNDS = 5;
export const ROUND_SECONDS = 15;
/** The group has to stay in the target state this long. */
export const HOLD_SECONDS = 1.5;
/** A pause before each round, to show how the last one went. The clock doesn't run. */
export const PAUSE_SECONDS = 2.5;
/** For making it at the last moment, and the most extra for being quick. */
export const POINTS_FOR_MAKING_IT = 40;
export const POINTS_FOR_SPEED = 60;
/**
 * With one person the clock waits this long for a friend, then the game ends.
 * With nobody at all it only waits: the shell ends games everyone has left.
 */
export const WAIT_FOR_FRIEND_SECONDS = 20;

/** What the challenge needs to know about the group each frame. */
export interface Substance {
  state: MatterState;
  timeInState: number;
  presence: Presence;
  /** The states this many people can get into on this floor. */
  reachable: readonly MatterState[];
}

export class Challenge {
  phase: "pause" | "round" | "finished" = "pause";
  /** The round being played or about to start, counting from 1. */
  round = 1;
  target: MatterState | null = null;
  secondsLeft = ROUND_SECONDS;
  points = 0;
  /** Points from the last round: 0 if time ran out, null before the first one ends. */
  lastPoints: number | null = null;
  /** The rounds so far: what was asked for, and whether the group made it. */
  readonly results: { target: MatterState; made: boolean }[] = [];
  private pausedFor = 0;
  private aloneFor = 0;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  update(group: Substance, dt: number): void {
    if (this.phase === "finished") return;
    if (group.presence !== "group") {
      if (group.presence === "alone") this.aloneFor += dt;
      if (this.aloneFor >= WAIT_FOR_FRIEND_SECONDS) this.phase = "finished";
      return;
    }
    this.aloneFor = 0;

    if (this.phase === "pause") {
      this.pausedFor += dt;
      if (this.pausedFor >= PAUSE_SECONDS) this.startRound(group);
      return;
    }
    // Someone joined, and now there isn't room for this one. Ask for another.
    if (this.target && !group.reachable.includes(this.target)) {
      this.startRound(group);
      return;
    }
    this.secondsLeft = Math.max(this.secondsLeft - dt, 0);
    if (group.state === this.target && group.timeInState >= HOLD_SECONDS) {
      const quick = this.secondsLeft / ROUND_SECONDS;
      // Tens are easier to add up and read across a room.
      this.endRound(POINTS_FOR_MAKING_IT + Math.round((POINTS_FOR_SPEED * quick) / 10) * 10);
    } else if (this.secondsLeft === 0) {
      this.endRound(0);
    }
  }

  private startRound(group: Substance): void {
    // Never the state they're already in, and not the same target twice
    // running after a miss, unless it's the only one left.
    const different = group.reachable.filter((state) => state !== group.state);
    const fresh = different.filter((state) => state !== this.target);
    const choices = fresh.length > 0 ? fresh : different;
    this.target = choices[Math.floor(this.random() * choices.length)] ?? null;
    this.secondsLeft = ROUND_SECONDS;
    this.phase = "round";
  }

  private endRound(points: number): void {
    this.points += points;
    this.lastPoints = points;
    if (this.target) this.results.push({ target: this.target, made: points > 0 });
    this.pausedFor = 0;
    if (this.round === ROUNDS) {
      this.phase = "finished";
    } else {
      this.round += 1;
      this.phase = "pause";
    }
  }
}
