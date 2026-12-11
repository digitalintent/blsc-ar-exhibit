/**
 * Constellation: a cooperative mode. Stars appear on the floor, and
 * everyone works together to stand on all of them at the same time. Hold it
 * for a moment and the constellation is complete: a short celebration, then
 * a new one appears.
 *
 * There is no "who" here (SPEC.md G-3). A star is covered when anyone is
 * close enough to it, whoever they are. People can merge, split, come and go
 * at any moment and the rules only ever ask "is someone on this star now?".
 *
 * This file holds all the rules and no Phaser, so it can be tested with the
 * harness in `game/test/harness.ts`. `scene.ts` only draws what this says.
 */
import type { FloorPoint, FloorSize, ModeInfo, ModeLogic } from "../api.ts";

export const info: ModeInfo = {
  id: "constellation",
  name: "Constellation",
  category: "cooperative",
  description: "Work together to stand on every star at the same time.",
};

// ---------------------------------------------------------------------------
// Tunable constants. Distances are in metres, times in seconds.
// ---------------------------------------------------------------------------

/** How close someone must be to a star's centre to cover it. */
export const STAR_CAPTURE_RADIUS = 0.4;

/**
 * Smallest distance between two stars. It's more than twice the capture
 * radius, so one person can never cover two stars at once.
 */
export const STAR_SPACING = 1.0;

/** Keep star centres at least this far from the edge of the floor. */
export const EDGE_MARGIN = 0.4;

/** Fewest and most stars in a constellation. */
export const MIN_STARS = 1;
export const MAX_STARS = 8;

/**
 * How long every star must be covered at once to complete the
 * constellation. Long enough that someone walking across a star at normal
 * speed (about 0.6 s on it) doesn't set it off, short enough to feel snappy.
 */
export const HOLD_SECONDS = 0.8;

/** How long the celebration lasts before the next constellation appears. */
export const CELEBRATION_SECONDS = 2.5;

/**
 * Blobs merge when people stand close together, so a single frame's count
 * can be low. We use the most people seen during this many seconds.
 */
export const PEOPLE_MEMORY_SECONDS = 1.5;

/**
 * If there have been too few people to cover every star for this long
 * (people left), the constellation is swapped for a smaller one. Long
 * enough to ignore someone stepping off for a moment.
 */
export const TOO_FEW_PEOPLE_SECONDS = 4;

/** How many random spots to try when placing stars (see `placeStars`). */
const PLACEMENT_TRIES = 40;

// ---------------------------------------------------------------------------

/** A star on the floor, and whether someone is on it this frame. */
export interface Star extends FloorPoint {
  covered: boolean;
}

/** Playing: waiting for every star to be covered. Celebrating: just completed. */
export type Phase = "playing" | "celebrating";

/** A source of random numbers in [0, 1), like `Math.random`. Tests pass their own. */
export type RandomSource = () => number;

/** How many stars to give this many people: one each, within limits. */
export function starsFor(people: number): number {
  return Math.min(Math.max(Math.floor(people), MIN_STARS), MAX_STARS);
}

/**
 * Up to `count` star positions on the floor, at least `STAR_SPACING` apart
 * and at least `EDGE_MARGIN` from the edges.
 *
 * It throws random darts at the floor and keeps each one that isn't too
 * close to a star already kept. It does this several times and keeps the
 * best attempt. A small floor may not have room for `count` stars; then it
 * returns as many as fit (always at least one). The same random source
 * gives the same stars, which is what makes the tests repeatable.
 *
 * The stars come back in "join the dots" order: each one is the nearest
 * remaining star to the one before, so lines between them make a tidy
 * shape rather than a scribble.
 */
export function placeStars(count: number, floor: FloorSize, random: RandomSource): FloorPoint[] {
  const wanted = Math.max(1, Math.floor(count));
  const width = usableLength(floor.width);
  const height = usableLength(floor.height);
  // The area star centres may use. On a floor narrower than two margins,
  // that's just the middle line.
  const marginX = Math.min(EDGE_MARGIN, width / 2);
  const marginY = Math.min(EDGE_MARGIN, height / 2);
  const randomSpot = (): FloorPoint => ({
    x: marginX + random() * (width - 2 * marginX),
    y: marginY + random() * (height - 2 * marginY),
  });

  let best: FloorPoint[] = [];
  for (let attempt = 0; attempt < PLACEMENT_TRIES && best.length < wanted; attempt++) {
    const stars: FloorPoint[] = [];
    for (let dart = 0; dart < wanted * PLACEMENT_TRIES && stars.length < wanted; dart++) {
      const spot = randomSpot();
      if (stars.every((star) => distance(star, spot) >= STAR_SPACING)) stars.push(spot);
    }
    if (stars.length > best.length) best = stars;
  }
  return joinTheDots(best);
}

/** The rules of Constellation. The scene reads the public fields to draw. */
export class ConstellationLogic implements ModeLogic {
  /** The stars to stand on, in "join the dots" order. */
  stars: Star[] = [];
  phase: Phase = "playing";
  /** Constellations completed since the mode started (this session). */
  completed = 0;
  /** Seconds every star has been covered at once, so far. */
  holdSeconds = 0;
  /** Seconds since the celebration started (only while celebrating). */
  celebrationSeconds = 0;
  /** Seconds since the current stars appeared, for a fade-in. */
  starsAge = 0;
  /** The most people seen recently (see `PEOPLE_MEMORY_SECONDS`). */
  recentPeople = 0;

  private readonly random: RandomSource;
  /** The floor size the stars were placed for. */
  private placedFor: FloorSize | null = null;
  private secondsSinceRecentPeoplePeak = 0;
  private secondsTooFewPeople = 0;

  constructor(random: RandomSource = Math.random) {
    this.random = random;
  }

  /** How far through the hold we are, 0 to 1. */
  get holdProgress(): number {
    return Math.min(this.holdSeconds / HOLD_SECONDS, 1);
  }

  /** How far through the celebration we are, 0 to 1. */
  get celebrationProgress(): number {
    return Math.min(this.celebrationSeconds / CELEBRATION_SECONDS, 1);
  }

  /** How many stars are covered right now. */
  get coveredCount(): number {
    return this.stars.filter((star) => star.covered).length;
  }

  update(people: readonly FloorPoint[], dt: number, floor: FloorSize): void {
    const seconds = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.starsAge += seconds;
    this.rememberPeopleCount(people.length, seconds);

    // First frame, or staff changed the floor size: the old stars may now be
    // off the floor or squashed against an edge, so start a fresh
    // constellation. It doesn't count as completed.
    if (this.placedFor === null || !sameSize(this.placedFor, floor)) {
      this.newConstellation(floor);
    }

    for (const star of this.stars) {
      star.covered = people.some((person) => distance(person, star) <= STAR_CAPTURE_RADIUS);
    }

    if (this.phase === "celebrating") {
      this.celebrationSeconds += seconds;
      if (this.celebrationSeconds >= CELEBRATION_SECONDS) this.newConstellation(floor);
      return;
    }

    // Every star needs someone on it at the same moment. If anyone steps
    // off, the hold starts again from zero.
    const allCovered = this.stars.length > 0 && this.stars.every((star) => star.covered);
    this.holdSeconds = allCovered ? this.holdSeconds + seconds : 0;
    if (this.holdSeconds >= HOLD_SECONDS) {
      this.completed += 1;
      this.phase = "celebrating";
      this.celebrationSeconds = 0;
      return;
    }

    this.shrinkIfTooFewPeople(floor, seconds);
  }

  /** Place new stars, sized for the people here recently. */
  private newConstellation(floor: FloorSize): void {
    this.stars = placeStars(starsFor(this.recentPeople), floor, this.random).map((spot) => ({
      ...spot,
      covered: false,
    }));
    this.placedFor = { width: floor.width, height: floor.height };
    this.phase = "playing";
    this.holdSeconds = 0;
    this.celebrationSeconds = 0;
    this.starsAge = 0;
    this.secondsTooFewPeople = 0;
  }

  /**
   * People joining mid-round don't change the stars: the extra helpers just
   * make it easier, and new stars arrive with the next constellation. But if
   * people leave and there aren't enough left to cover every star, the
   * round can't be won. After a while, swap in a smaller constellation.
   * An empty floor ends up with a single star, ready for the next visitor.
   */
  private shrinkIfTooFewPeople(floor: FloorSize, seconds: number): void {
    const tooFew = this.stars.length > starsFor(this.recentPeople);
    this.secondsTooFewPeople = tooFew ? this.secondsTooFewPeople + seconds : 0;
    if (this.secondsTooFewPeople >= TOO_FEW_PEOPLE_SECONDS) this.newConstellation(floor);
  }

  /** Track the most people seen over the last `PEOPLE_MEMORY_SECONDS`. */
  private rememberPeopleCount(count: number, seconds: number): void {
    this.secondsSinceRecentPeoplePeak += seconds;
    if (count >= this.recentPeople || this.secondsSinceRecentPeoplePeak > PEOPLE_MEMORY_SECONDS) {
      this.recentPeople = count;
      this.secondsSinceRecentPeoplePeak = 0;
    }
  }
}

function distance(a: FloorPoint, b: FloorPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Whether two floor sizes are the same, treating any unusable length as 0. */
function sameSize(a: FloorSize, b: FloorSize): boolean {
  return (
    usableLength(a.width) === usableLength(b.width) &&
    usableLength(a.height) === usableLength(b.height)
  );
}

/** A floor length we can safely place stars in: never negative or NaN. */
function usableLength(metres: number): number {
  return Number.isFinite(metres) && metres > 0 ? metres : 0;
}

/** Reorder stars so each is the nearest unvisited one to the star before. */
function joinTheDots(stars: FloorPoint[]): FloorPoint[] {
  const left = [...stars];
  const ordered: FloorPoint[] = [];
  let current = left.shift();
  while (current) {
    ordered.push(current);
    const from: FloorPoint = current;
    let nearest = -1;
    for (let i = 0; i < left.length; i++) {
      if (nearest < 0 || distance(from, left[i]!) < distance(from, left[nearest]!)) nearest = i;
    }
    current = nearest < 0 ? undefined : left.splice(nearest, 1)[0];
  }
  return ordered;
}
