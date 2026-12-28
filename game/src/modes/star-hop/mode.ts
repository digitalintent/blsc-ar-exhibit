/**
 * Star hop: a cooperative mode for one person or many. A whole real
 * constellation appears on the floor, or as much of it as fits. Stand on a
 * star and it turns gold and stays gold, so one child can light them all, one
 * after another, in any order. When every star is lit, the view zooms out to
 * show the whole constellation, then another one appears.
 *
 * How it differs from Constellation (`../constellation/`): there, the stars
 * match the number of people and all have to be covered at the same moment.
 * Here, the number of people doesn't matter at all. The sky, the layout and
 * the drawing are shared.
 *
 * There is no "who" here (SPEC.md G-3): a star only asks "is someone on me?".
 *
 * This file holds the rules and no Phaser, so it can be tested with the
 * harness in `game/test/harness.ts`.
 */
import type { FloorPoint, FloorSize, ModeInfo } from "../api.ts";
import {
  CELEBRATION_SECONDS,
  placeConstellation,
  placePart,
  RECENT_CONSTELLATIONS,
  sameSize,
  type Phase,
  type Placement,
  type RandomSource,
  type SkyGame,
  type SkyPlacement,
} from "../constellation/mode.ts";
import { CONSTELLATIONS, distance, type Constellation } from "../constellation/sky.ts";

export const info: ModeInfo = {
  id: "star-hop",
  name: "Star hop",
  category: "cooperative",
  description: "Stand on the stars one after another to light up a whole constellation.",
  instruction: "Step on the stars one by one",
};

// ---------------------------------------------------------------------------
// Tunable constants. Distances are in metres, times in seconds.
// ---------------------------------------------------------------------------

/** How long a game lasts, celebrations included. A celebration is shown to its end. */
export const GAME_SECONDS = 180;

/** How close someone must be to a star's centre to light it. */
export const STAR_RADIUS = 0.2;

/**
 * Smallest distance between two stars. More than twice the star radius, so
 * one person can never light two at once. It's closer than in Constellation
 * because nobody has to stand on neighbouring stars at the same time, and
 * closer stars mean more of the real constellation fits.
 */
export const STAR_SPACING = 0.45;

/**
 * How long to stand on a star to light it. Short, so moving from star to star
 * feels quick, but long enough that brushing past one doesn't light it.
 */
export const LIGHT_SECONDS = 0.5;

/** Most stars at once, so a big floor doesn't become a chore for one child. */
export const MOST_STARS = 12;

/** Constellations with fewer stars than this on the floor are passed over, if others do better. */
export const FEWEST_STARS = 4;

// ---------------------------------------------------------------------------

/** A star on the floor. Once lit, it stays lit. */
export interface HopStar extends FloorPoint {
  /** How long someone has stood on it, in seconds. Drains if they step off too soon. */
  stood: number;
  lit: boolean;
}

/**
 * As many stars of one real constellation as fit on the floor, up to
 * `MOST_STARS`: all of them if possible. Constellations are tried in a random
 * order, leaving the `recent` ones (ids, oldest first) until last.
 */
export function placeWhole(
  floor: FloorSize,
  random: RandomSource,
  recent: readonly string[] = [],
): Placement {
  const order = CONSTELLATIONS.map((constellation) => ({ constellation, key: random() }))
    .sort(
      (a, b) =>
        recent.indexOf(a.constellation.id) - recent.indexOf(b.constellation.id) || a.key - b.key,
    )
    .map(({ constellation }) => constellation);
  for (const constellation of order) {
    const placement = largestPart(constellation, floor, random);
    if (placement) return placement;
  }
  // A tiny floor: whatever fits, down to a single star.
  return placeConstellation(FEWEST_STARS, floor, random, recent);
}

/** The biggest piece of this constellation that fits, or `null` if that's fewer than `FEWEST_STARS`. */
function largestPart(
  constellation: Constellation,
  floor: FloorSize,
  random: RandomSource,
): Placement | null {
  const most = Math.min(constellation.stars.length, MOST_STARS);
  for (let count = most; count >= FEWEST_STARS; count--) {
    const placement = placePart(constellation, count, floor, random, STAR_SPACING);
    if (placement) return placement;
  }
  return null;
}

/** The rules of Star hop. The scene reads the public fields to draw. */
export class StarHopLogic implements SkyGame {
  stars: HopStar[] = [];
  lines: [number, number][] = [];
  sky: SkyPlacement | null = null;
  readonly starRadius = STAR_RADIUS;
  starsAge = 0;
  phase: Phase = "playing";
  /** Stars lit since the game started: the score. */
  starsLit = 0;
  /** Constellations finished since the game started. */
  completed = 0;
  /** Playing time left, in seconds. */
  secondsLeft = GAME_SECONDS;

  private readonly random: RandomSource;
  /** Ids of the last few constellations, oldest first, so they don't repeat. */
  private recent: string[] = [];
  /** The floor size the stars were placed for. */
  private placedFor: FloorSize | null = null;
  private celebrationSeconds = 0;

  constructor(random: RandomSource = Math.random) {
    this.random = random;
  }

  /** Time is up, and no celebration is still showing. */
  get finished(): boolean {
    return this.secondsLeft <= 0 && (this.phase === "playing" || this.celebrationProgress >= 1);
  }

  get celebrationProgress(): number {
    return Math.min(this.celebrationSeconds / CELEBRATION_SECONDS, 1);
  }

  isLit(star: number): boolean {
    return this.stars[star]!.lit;
  }

  ringProgress(star: number): number {
    const { lit, stood } = this.stars[star]!;
    return lit ? 0 : stood / LIGHT_SECONDS;
  }

  update(people: readonly FloorPoint[], dt: number, floor: FloorSize): void {
    const seconds = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.starsAge += seconds;

    // First frame, or staff changed the floor size: the old stars may now be
    // off the floor, so start afresh. Stars already lit still count.
    if (this.placedFor === null || !sameSize(this.placedFor, floor)) this.newConstellation(floor);

    this.secondsLeft = Math.max(this.secondsLeft - seconds, 0);

    if (this.phase === "celebrating") {
      this.celebrationSeconds += seconds;
      const over = this.celebrationSeconds >= CELEBRATION_SECONDS;
      // No new stars once time is up: they'd only flash by.
      if (over && !this.finished) this.newConstellation(floor);
      return;
    }
    if (this.finished) return;

    for (const star of this.stars) {
      if (star.lit) continue;
      const someoneIsOn = people.some((person) => distance(person, star) <= STAR_RADIUS);
      // Draining instead of resetting forgives the camera missing someone for a moment.
      star.stood = Math.max(star.stood + (someoneIsOn ? seconds : -seconds), 0);
      if (star.stood < LIGHT_SECONDS) continue;
      star.lit = true;
      this.starsLit += 1;
    }

    if (this.stars.every((star) => star.lit)) {
      this.completed += 1;
      this.phase = "celebrating";
      this.celebrationSeconds = 0;
    }
  }

  private newConstellation(floor: FloorSize): void {
    const { stars, lines, sky } = placeWhole(floor, this.random, this.recent);
    if (sky) {
      const { id } = sky.constellation;
      const others = this.recent.filter((other) => other !== id);
      this.recent = [...others, id].slice(-RECENT_CONSTELLATIONS);
    }
    this.stars = stars.map((spot) => ({ ...spot, stood: 0, lit: false }));
    this.lines = lines;
    this.sky = sky;
    this.placedFor = { width: floor.width, height: floor.height };
    this.phase = "playing";
    this.celebrationSeconds = 0;
    this.starsAge = 0;
  }
}
