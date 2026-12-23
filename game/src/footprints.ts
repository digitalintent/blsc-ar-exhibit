/**
 * Footprints for the attract screen: a few unseen walkers stroll up and down
 * the sides of the floor, leaving a trail of small shoe prints that fade
 * behind them, like footsteps on an old magical map. It hints at what the
 * exhibit is (walking about on the floor) without shouting, and keeps clear
 * of the logos and the words in the middle.
 *
 * Pure maths, no Phaser: `footprintsAt(seconds)` says where every visible
 * print is at that moment, so the same time always gives the same picture
 * and nothing needs remembering between frames. `shell/screens/attract.ts`
 * draws them.
 */

/** One shoe print. Positions are shares of the floor's width and height, 0 to 1. */
export interface Footprint {
  x: number;
  y: number;
  /** Direction the toe points, in radians (0 is to the right, π/2 is down the screen). */
  angle: number;
  left: boolean;
  /** 1 just made, fading to 0. */
  strength: number;
}

/** Seconds between one walker's steps. */
export const STEP_SECONDS = 0.75;
/** Seconds a print takes to fade away: how long a trail is. */
export const TRAIL_SECONDS = 5;
/** How far a print sits to the side of the walker's path, as a share of the floor's height. */
export const STRIDE_WIDTH = 0.028;
/** Seconds to walk from one end of the floor to the other. */
const CROSSING_SECONDS = 9;
/** Walkers start and finish this far past the ends, where prints aren't drawn. */
const PAST_THE_ENDS = 0.15;
/** How far a walker drifts to each side, as a share of the floor's width. */
const SWAY = 0.045;

/** Footprints stay this close to the left and right edges, as a share of the width. */
export const SIDE_LANE = 0.22;

/** Each walker's lane (its middle), direction, and head start in seconds. */
const WALKERS = [
  { lane: 0.12, up: true, start: 0 },
  { lane: 0.88, up: false, start: 4.3 },
] as const;

/**
 * Every print visible at `seconds`, oldest first. `aspect` is the floor's
 * width divided by its height, so headings and stride follow its real shape.
 */
export function footprintsAt(seconds: number, aspect = 4 / 3): Footprint[] {
  const prints: Footprint[] = [];
  const now = Math.max(seconds, 0);
  const width = Math.max(aspect, 1e-6);
  for (const walker of WALKERS) {
    const walked = now + walker.start;
    const last = Math.floor(walked / STEP_SECONDS);
    const first = Math.max(Math.ceil((walked - TRAIL_SECONDS) / STEP_SECONDS), 0);
    for (let step = first; step <= last; step++) {
      const t = step * STEP_SECONDS;
      const strength = 1 - (walked - t) / TRAIL_SECONDS;
      const at = pathAt(walker, t);
      if (strength <= 0 || at.y < 0 || at.y > 1) continue;
      const ahead = pathAt(walker, t + 0.01);
      // Heading in real proportions: x is stretched by the aspect ratio.
      const angle = Math.atan2(ahead.y - at.y, (ahead.x - at.x) * width);
      const left = step % 2 === 0;
      // Left foot to the left of the path as you walk, right foot to the right.
      const sideways = (left ? -1 : 1) * STRIDE_WIDTH;
      prints.push({
        x: at.x + (-Math.sin(angle) * sideways) / width,
        y: at.y + Math.cos(angle) * sideways,
        angle,
        left,
        strength,
      });
    }
  }
  return prints;
}

/** Where a walker is after `t` seconds: along the floor, swaying from side to side. */
function pathAt(walker: (typeof WALKERS)[number], t: number): { x: number; y: number } {
  const along = (t / CROSSING_SECONDS) % 1;
  const y = -PAST_THE_ENDS + along * (1 + 2 * PAST_THE_ENDS);
  return {
    x: walker.lane + SWAY * Math.sin(t * 0.9),
    y: walker.up ? 1 - y : y,
  };
}
