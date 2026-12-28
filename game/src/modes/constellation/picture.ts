/** Constellation's picture for the lobby and the intro: stars lighting up and joining. */
import type * as Phaser from "phaser";
import type { ModePicture } from "../api.ts";

const STAR_COLOUR = 0xffd34d;
const UNLIT_COLOUR = 0xe8eeff;
const LINE_COLOUR = 0xfff1c9;
const PERSON_COLOUR = 0x7fe0ff;

/** Star places, as shares of the circle's radius from its middle. */
const STARS = [
  { x: -0.62, y: -0.28 },
  { x: -0.18, y: -0.6 },
  { x: 0.42, y: -0.5 },
  { x: 0.66, y: 0.12 },
  { x: 0.18, y: 0.6 },
  { x: -0.45, y: 0.45 },
];
const LOOP_SECONDS = 8;
/** More than this many wouldn't fit in a row. */
const MOST_STARS_SHOWN = 12;
/** When all the stars are lit, as a share of the loop. */
const ALL_LIT = 0.6;

export const picture: ModePicture = {
  background: 0x0b0d63,
  accent: STAR_COLOUR,
  draw(g, x, y, radius, time) {
    const progress = (time % LOOP_SECONDS) / LOOP_SECONDS;
    const lit = Math.min(progress / ALL_LIT, 1) * STARS.length;
    const at = (point: { x: number; y: number }) => ({
      x: x + point.x * radius,
      y: y + point.y * radius,
    });

    if (lit >= STARS.length) {
      g.lineStyle(radius * 0.04, LINE_COLOUR, 1);
      STARS.forEach((star, i) => {
        const [from, to] = [at(star), at(STARS[(i + 1) % STARS.length]!)];
        g.lineBetween(from.x, from.y, to.x, to.y);
      });
    }
    STARS.forEach((star, i) => {
      const centre = at(star);
      const isLit = lit >= i + 1;
      g.fillStyle(isLit ? STAR_COLOUR : UNLIT_COLOUR, isLit ? 1 : 0.55);
      drawStar(g, centre.x, centre.y, radius * (isLit ? 0.17 : 0.1));
      // Someone walks from the middle onto each star in turn.
      const walked = Math.min(Math.max(lit - i, 0), 1);
      if (walked === 0) return;
      const person = at({ x: star.x * walked, y: star.y * walked });
      g.lineStyle(radius * 0.035, PERSON_COLOUR, 1);
      g.strokeCircle(person.x, person.y, radius * 0.2);
    });
  },
  /** A star for each constellation finished. */
  drawScore(g, { x, y, width, height }, score) {
    const shown = Math.min(score, MOST_STARS_SHOWN);
    const step = Math.min(width / (shown + 0.5), height);
    g.fillStyle(STAR_COLOUR, 1);
    for (let i = 0; i < shown; i += 1) {
      drawStar(g, x + width / 2 + (i - (shown - 1) / 2) * step, y + height / 2, step * 0.36);
    }
  },
};

/** The goal without words (SH-14): someone walks onto a star and it lights up. */
export function drawGoalPicture(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  time: number,
  colour: number,
): void {
  const walked = Math.min((time % 3) / 1.5, 1);
  g.fillStyle(colour, walked === 1 ? 1 : 0.35);
  drawStar(g, x, y, size * 0.26);
  g.lineStyle(size * 0.06, colour, 1);
  g.strokeCircle(x - size * 0.6 * (1 - walked), y, size * 0.34);
}

/** A four-pointed star, reaching this far from its middle. */
export function drawStar(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  reach: number,
): void {
  const waist = reach * 0.22;
  g.fillTriangle(x - waist, y - waist, x + waist, y - waist, x, y - reach);
  g.fillTriangle(x - waist, y + waist, x + waist, y + waist, x, y + reach);
  g.fillTriangle(x - waist, y - waist, x - waist, y + waist, x - reach, y);
  g.fillTriangle(x + waist, y - waist, x + waist, y + waist, x + reach, y);
  g.fillRect(x - waist, y - waist, 2 * waist, 2 * waist);
}
