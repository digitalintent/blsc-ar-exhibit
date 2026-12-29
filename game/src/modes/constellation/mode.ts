/**
 * Constellation: a cooperative mode. Stars appear on the floor, and
 * everyone works together to stand on all of them at the same time. Hold it
 * for a moment and the constellation is complete: the view zooms out to show
 * the real constellation they made, then a new one appears. Each one completed
 * makes the next one's stars smaller, so people have to stand more exactly.
 *
 * The stars are real: part of a real constellation (see `sky.ts`), one star
 * per person, scaled up to fill the floor. If no piece that big fits the
 * floor with the stars far enough apart, fewer stars are used.
 *
 * There is no "who" here (SPEC.md G-3). A star is covered when anyone is
 * close enough to it, whoever they are. People can merge, split, come and go
 * at any moment and the rules only ever ask "is someone on this star now?".
 *
 * This file holds all the rules and no Phaser, so it can be tested with the
 * harness in `game/test/harness.ts`. `scene.ts` only draws what this says.
 */
import type { FloorPoint, FloorSize, ModeInfo, ModeLogic } from "../api.ts";
import {
  chartOf,
  chartToFloor,
  CONSTELLATIONS,
  connectedPart,
  distance,
  fitView,
  linesWithin,
  wholeView,
  type Constellation,
  type SkyView,
} from "./sky.ts";

export const info: ModeInfo = {
  id: "constellation",
  name: "Constellation",
  category: "cooperative",
  description: "Work together to stand on every star at the same time.",
  instruction: "Stand on every star together",
};

// ---------------------------------------------------------------------------
// Tunable constants. Distances are in metres, times in seconds.
// ---------------------------------------------------------------------------

/**
 * How long a game lasts, celebrations included. If time runs out during a
 * celebration, it's shown to its end first.
 */
export const GAME_SECONDS = 180;

/**
 * How close someone must be to a star's centre to cover it. The first
 * constellation uses the largest radius, and each one completed takes a step
 * off the next, down to the smallest. The smallest leaves room for people
 * swaying and for the camera's estimate of where they are to wobble.
 */
export const LARGEST_STAR_RADIUS = 0.28;
export const SMALLEST_STAR_RADIUS = 0.2;
export const STAR_RADIUS_STEP = 0.02;

/**
 * Smallest distance between two stars. It's more than twice the largest
 * star radius, so one person can never cover two stars at once. Closer stars
 * let more people play on a small floor, but people standing this close can
 * look like one blob to the camera, so check on site before going lower.
 */
export const STAR_SPACING = 0.6;

/** Keep star centres at least this far from the edge of the floor. */
export const EDGE_MARGIN = 0.2;

/**
 * Fewest stars in a constellation. There's no fixed most: `placeConstellation`
 * uses as many as there are people, if the floor and a constellation have room.
 */
export const MIN_STARS = 1;

/**
 * How long every star must be covered at once to complete the
 * constellation. Long enough that someone walking across a star at normal
 * speed (about 0.6 s on it) doesn't set it off, short enough to feel snappy.
 */
export const HOLD_SECONDS = 0.8;

/**
 * How long the celebration lasts before the next constellation appears:
 * long enough to zoom out and read the constellation's name.
 */
export const CELEBRATION_SECONDS = 6.5;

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

/** How many recent constellations to avoid repeating, if any others fit. */
export const RECENT_CONSTELLATIONS = 5;

/** How many random spots to try when placing stars (see `placeStars`). */
const PLACEMENT_TRIES = 40;

/** How many different parts of one constellation to try fitting on the floor. */
const PART_TRIES = 4;

/**
 * Constellations with up to this many more stars than are needed are tried
 * first, so groups more often get a whole constellation, or most of one.
 */
const PREFER_EXTRA_STARS = 4;

/**
 * Real star patterns are uneven: a few stars of a figure may sit closer
 * together than people can stand. Such stars are nudged apart by up to this
 * many metres, which keeps the shape recognisable.
 */
export const MAX_NUDGE = 0.28;

/** Rounds of nudging stars apart (see `nudgeApart`). */
const NUDGE_ROUNDS = 60;

/** A lone star is drawn this much larger than its whole constellation would be. */
const LONE_STAR_ZOOM = 1.6;

// ---------------------------------------------------------------------------

/** A star on the floor, and whether someone is on it this frame. */
export interface Star extends FloorPoint {
  covered: boolean;
}

/** Which real constellation the stars on the floor come from, and how it's laid out. */
export interface SkyPlacement {
  constellation: Constellation;
  /** For each star on the floor, its index in `constellation.stars`. */
  part: number[];
  /** Turns the constellation's chart into floor metres. */
  view: SkyView;
}

/** Stars to stand on, the lines between them, and where they come from. */
export interface Placement {
  stars: FloorPoint[];
  /** Lines between stars, as pairs of indexes into `stars`. */
  lines: [number, number][];
  /** The real constellation, or `null` for random stars. */
  sky: SkyPlacement | null;
}

/** Playing: waiting for every star to be covered. Celebrating: just completed. */
export type Phase = "playing" | "celebrating";

/**
 * What the scene needs to know to draw a game made of real constellations.
 * Star hop (`../star-hop/`) has other rules but looks the same, so it shares
 * the scene by providing this too.
 */
export interface SkyGame extends ModeLogic {
  /** The stars to stand on. */
  readonly stars: readonly FloorPoint[];
  /** Lines between stars, as pairs of indexes into `stars`. */
  readonly lines: readonly [number, number][];
  /** The real constellation the stars come from, or `null` for random stars. */
  readonly sky: SkyPlacement | null;
  /** How close someone must be to a star to be on it, in metres. */
  readonly starRadius: number;
  /** Seconds since the current stars appeared. */
  readonly starsAge: number;
  readonly phase: Phase;
  /** Seconds every star has been covered at once, in a game that asks for that. */
  readonly holdSeconds?: number;
  /** How far through the celebration we are, 0 to 1. */
  readonly celebrationProgress: number;
  /** Whether this star is gold. */
  isLit(star: number): boolean;
  /** How full this star's ring is, 0 to 1. */
  ringProgress(star: number): number;
}

/** A source of random numbers in [0, 1), like `Math.random`. Tests pass their own. */
export type RandomSource = () => number;

/** How close people must be to a star once this many constellations are completed. */
export function starRadiusFor(completed: number): number {
  return Math.max(LARGEST_STAR_RADIUS - completed * STAR_RADIUS_STEP, SMALLEST_STAR_RADIUS);
}

/** How many stars to try to give this many people: one each, and at least one. */
export function starsFor(people: number): number {
  return Math.max(Math.floor(people), MIN_STARS);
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

/**
 * Stars from a real constellation, laid out on the floor: a piece of the
 * figure joined by its lines, as large as fits inside the edge margin, with
 * the stars at least `STAR_SPACING` apart. One star per person (`count`) if
 * that fits; if no constellation has a piece that big that fits the floor,
 * fewer stars, so there's always a real constellation to name at the end.
 * Constellations are tried in a random order, leaving the `recent` ones (ids,
 * oldest first) until last, the most recent last of all.
 */
export function placeConstellation(
  count: number,
  floor: FloorSize,
  random: RandomSource,
  recent: readonly string[] = [],
): Placement {
  for (let stars = Math.max(1, Math.floor(count)); stars >= 1; stars--) {
    const placement = placeExactly(stars, floor, random, recent);
    if (placement) return placement;
  }
  // Only if there were no constellations at all.
  const stars = placeStars(count, floor, random);
  return {
    stars,
    lines: stars.slice(1).map((_, i): [number, number] => [i, i + 1]),
    sky: null,
  };
}

/** `count` stars from a real constellation, or `null` if no piece that big fits. */
function placeExactly(
  count: number,
  floor: FloorSize,
  random: RandomSource,
  recent: readonly string[] = [],
): Placement | null {
  const wanted = Math.max(1, Math.floor(count));

  const order = CONSTELLATIONS.map((constellation) => ({ constellation, key: random() }))
    .sort((a, b) => rank(a.constellation) - rank(b.constellation) || a.key - b.key)
    .map(({ constellation }) => constellation);
  function rank(constellation: Constellation): number {
    const playedAt = recent.indexOf(constellation.id);
    if (playedAt >= 0) return 2 + playedAt;
    const extra = constellation.stars.length - wanted;
    return extra >= 0 && extra <= PREFER_EXTRA_STARS ? 0 : 1;
  }

  for (const constellation of order) {
    const placement = placePart(constellation, wanted, floor, random);
    if (placement) return placement;
  }
  return null;
}

/**
 * `wanted` joined stars of this constellation, laid out on the floor at least
 * `spacing` apart, or `null` if no piece that big was found that fits.
 */
export function placePart(
  constellation: Constellation,
  wanted: number,
  floor: FloorSize,
  random: RandomSource,
  spacing = STAR_SPACING,
): Placement | null {
  if (constellation.stars.length < wanted) return null;
  const width = usableLength(floor.width);
  const height = usableLength(floor.height);
  const marginX = Math.min(EDGE_MARGIN, width / 2);
  const marginY = Math.min(EDGE_MARGIN, height / 2);
  const box = {
    left: marginX,
    top: marginY,
    width: width - 2 * marginX,
    height: height - 2 * marginY,
  };
  const chart = chartOf(constellation);
  for (let attempt = 0; attempt < PART_TRIES; attempt++) {
    const part = connectedPart(constellation, wanted, random);
    if (part.length < wanted) continue;
    let view: SkyView | null;
    if (wanted === 1) {
      // One star could be any size: put it somewhere random, a little
      // larger than the whole constellation will be when we zoom out.
      const spot = { x: box.left + random() * box.width, y: box.top + random() * box.height };
      const scale = wholeView(constellation, { width, height }).scale * LONE_STAR_ZOOM;
      const star = chart[part[0]!]!;
      view = { scale, offsetX: spot.x - star.x * scale, offsetY: spot.y - star.y * scale };
    } else {
      view = fitView(
        part.map((i) => chart[i]!),
        box,
      );
    }
    if (!view) continue;
    const placed = view;
    const stars = nudgeApart(
      part.map((i) => chartToFloor(chart[i]!, placed)),
      box,
      spacing,
    );
    if (!stars) continue;
    return { stars, lines: linesWithin(constellation, part), sky: { constellation, part, view } };
  }
  return null;
}

/**
 * Push stars that are closer than `spacing` apart, a little at a time,
 * keeping them inside the box. Returns the new positions, or `null` if that
 * would move any star more than `MAX_NUDGE` from where it really is.
 */
export function nudgeApart(
  stars: readonly FloorPoint[],
  box: { left: number; top: number; width: number; height: number },
  spacing = STAR_SPACING,
): FloorPoint[] | null {
  const moved = stars.map((star) => ({ ...star }));
  for (let round = 0; round < NUDGE_ROUNDS && !farEnoughApart(moved, spacing); round++) {
    for (let i = 0; i < moved.length; i++) {
      for (let j = i + 1; j < moved.length; j++) {
        const a = moved[i]!;
        const b = moved[j]!;
        const gap = distance(a, b);
        if (gap >= spacing) continue;
        // Two stars in the same spot: push them apart sideways.
        const dx = gap > 1e-9 ? (b.x - a.x) / gap : 1;
        const dy = gap > 1e-9 ? (b.y - a.y) / gap : 0;
        const push = (spacing - gap) / 2 + 1e-4;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
    for (const star of moved) {
      star.x = Math.min(Math.max(star.x, box.left), box.left + box.width);
      star.y = Math.min(Math.max(star.y, box.top), box.top + box.height);
    }
  }
  if (!farEnoughApart(moved, spacing)) return null;
  if (moved.some((star, i) => distance(star, stars[i]!) > MAX_NUDGE)) return null;
  return moved;
}

function farEnoughApart(stars: readonly FloorPoint[], spacing: number): boolean {
  for (let i = 0; i < stars.length; i++) {
    for (let j = i + 1; j < stars.length; j++) {
      if (distance(stars[i]!, stars[j]!) < spacing - 1e-9) return false;
    }
  }
  return true;
}

/** The rules of Constellation. The scene reads the public fields to draw. */
export class ConstellationLogic implements SkyGame {
  /** The stars to stand on. */
  stars: Star[] = [];
  /** How close someone must be to one of these stars to cover it, in metres. */
  starRadius = LARGEST_STAR_RADIUS;
  /** Lines between stars, as pairs of indexes into `stars`. */
  lines: [number, number][] = [];
  /** The real constellation the stars come from, or `null` for random stars. */
  sky: SkyPlacement | null = null;
  phase: Phase = "playing";
  /** Constellations completed since the mode started (this session). */
  completed = 0;
  /** Playing time left, in seconds. */
  secondsLeft = GAME_SECONDS;
  /** Seconds every star has been covered at once, so far. */
  holdSeconds = 0;
  /** Seconds since the celebration started (only while celebrating). */
  celebrationSeconds = 0;
  /** Seconds since the current stars appeared, for a fade-in. */
  starsAge = 0;
  /** The most people seen recently (see `PEOPLE_MEMORY_SECONDS`). */
  recentPeople = 0;

  private readonly random: RandomSource;
  /** Ids of the last few constellations, oldest first, so they don't repeat. */
  private recent: string[] = [];
  /** The floor size the stars were placed for. */
  private placedFor: FloorSize | null = null;
  private secondsSinceRecentPeoplePeak = 0;
  private secondsTooFewPeople = 0;

  constructor(random: RandomSource = Math.random) {
    this.random = random;
  }

  /** Time is up, and no celebration is still showing. */
  get finished(): boolean {
    return this.secondsLeft <= 0 && (this.phase === "playing" || this.celebrationProgress >= 1);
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

  isLit(star: number): boolean {
    return this.stars[star]!.covered || this.phase === "celebrating";
  }

  /** Everyone holds together, so every ring fills at once. */
  ringProgress(): number {
    return this.phase === "playing" ? this.holdProgress : 0;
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
      star.covered = people.some((person) => distance(person, star) <= this.starRadius);
    }

    this.secondsLeft = Math.max(this.secondsLeft - seconds, 0);

    if (this.phase === "celebrating") {
      this.celebrationSeconds += seconds;
      const over = this.celebrationSeconds >= CELEBRATION_SECONDS;
      // No new stars once time is up: they'd only flash by.
      if (over && !this.finished) this.newConstellation(floor);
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
    const placement = placeConstellation(
      starsFor(this.recentPeople),
      floor,
      this.random,
      this.recent,
    );
    if (placement.sky) {
      const id = placement.sky.constellation.id;
      this.recent = [...this.recent.filter((other) => other !== id), id].slice(
        -RECENT_CONSTELLATIONS,
      );
    }
    this.stars = placement.stars.map((spot) => ({ ...spot, covered: false }));
    this.starRadius = starRadiusFor(this.completed);
    this.lines = placement.lines;
    this.sky = placement.sky;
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

/** Whether two floor sizes are the same, treating any unusable length as 0. */
export function sameSize(a: FloorSize, b: FloorSize): boolean {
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
