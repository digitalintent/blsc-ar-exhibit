/**
 * Footprints for the attract screen: a few unseen walkers wander slowly
 * around the screen, leaving a trail of small shoe prints that fade behind
 * them, like footsteps on an old magical map. It hints at what the game is
 * (walking about on the floor) without shouting.
 *
 * Pure maths, no Phaser: `footprintsAt(seconds)` says where every visible
 * print is at that moment, so the same time always gives the same picture
 * and nothing needs remembering between frames. `AttractScene.ts` draws them.
 */

/** One shoe print. Positions are fractions of the screen, 0 to 1. */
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
/** How far a print sits to the side of the walker's path, as a fraction of the screen's shorter side. */
export const STRIDE_WIDTH = 0.02;

/**
 * Each walker's path: a slow wander made of two sine waves in each
 * direction, so it curves around without repeating for a long time. They
 * stay inside the middle 80% of the screen.
 */
const WALKERS = [
  { x: [0.3, 0.071, 0.4, 0.08, 0.23, 1.3], y: [0.28, 0.053, 2.1, 0.1, 0.31, 0.2], start: 0 },
  { x: [0.32, 0.047, 3.5, 0.07, 0.19, 2.2], y: [0.3, 0.083, 0.9, 0.08, 0.27, 4.1], start: 0.2 },
  { x: [0.28, 0.061, 5.1, 0.1, 0.29, 0.6], y: [0.26, 0.067, 3.3, 0.12, 0.17, 1.7], start: 0.35 },
] as const;

/** A walker's position at time t: [amplitude, speed, phase] twice, per direction. */
function wave(w: readonly number[], t: number): number {
  return 0.5 + w[0]! * Math.sin(w[1]! * t + w[2]!) + w[3]! * Math.sin(w[4]! * t + w[5]!);
}

function waveSlope(w: readonly number[], t: number): number {
  return w[0]! * w[1]! * Math.cos(w[1]! * t + w[2]!) + w[3]! * w[4]! * Math.cos(w[4]! * t + w[5]!);
}

/**
 * Every print visible at `seconds`, oldest first. `aspect` is the screen's
 * width divided by its height, so headings and stride follow the screen's
 * real shape.
 */
export function footprintsAt(seconds: number, aspect = 16 / 9): Footprint[] {
  const prints: Footprint[] = [];
  const now = Math.max(seconds, 0);
  const side = Math.max(aspect, 1e-6);
  WALKERS.forEach((walker) => {
    // Walkers are out of step with each other, so prints don't land together.
    const offset = walker.start * STEP_SECONDS;
    const last = Math.floor((now - offset) / STEP_SECONDS);
    const first = Math.ceil((now - offset - TRAIL_SECONDS) / STEP_SECONDS);
    for (let step = Math.max(first, 0); step <= last; step++) {
      const t = step * STEP_SECONDS + offset;
      const strength = 1 - (now - t) / TRAIL_SECONDS;
      if (strength <= 0) continue;
      // Heading in screen pixels: x is stretched by the aspect ratio.
      const dx = waveSlope(walker.x, t) * side;
      const dy = waveSlope(walker.y, t);
      const angle = Math.atan2(dy, dx);
      const left = step % 2 === 0;
      // Left foot to the left of the path as you walk, right foot to the right.
      const sideways = (left ? -1 : 1) * STRIDE_WIDTH;
      prints.push({
        x: wave(walker.x, t) + (-Math.sin(angle) * sideways) / side,
        y: wave(walker.y, t) + Math.cos(angle) * sideways,
        angle,
        left,
        strength,
      });
    }
  });
  return prints;
}
