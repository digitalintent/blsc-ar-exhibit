/** Constellation's picture for the lobby and the intro: stars lighting up and joining. */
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
      g.fillCircle(centre.x, centre.y, radius * (isLit ? 0.09 : 0.06));
      // Someone walks from the middle onto each star in turn.
      const walked = Math.min(Math.max(lit - i, 0), 1);
      if (walked === 0) return;
      const person = at({ x: star.x * walked, y: star.y * walked });
      g.lineStyle(radius * 0.035, PERSON_COLOUR, 1);
      g.strokeCircle(person.x, person.y, radius * 0.14);
    });
  },
};
