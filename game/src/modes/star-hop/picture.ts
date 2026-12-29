/** Star hop's picture for the lobby and the intro: one person lighting stars in turn. */
import type { ModePicture } from "../api.ts";
import { drawStar } from "../constellation/picture.ts";

const STAR_COLOUR = 0xffd34d;
const UNLIT_COLOUR = 0xe8eeff;
const LINE_COLOUR = 0xfff1c9;
const PERSON_COLOUR = 0x7fe0ff;

/** Star places, as shares of the circle's radius from its middle: the Big Dipper, handle first. */
const STARS = [
  { x: -0.76, y: -0.3 },
  { x: -0.42, y: -0.36 },
  { x: -0.14, y: -0.14 },
  { x: 0.14, y: 0.06 },
  { x: 0.2, y: 0.44 },
  { x: 0.62, y: 0.44 },
  { x: 0.7, y: 0.02 },
];
const LOOP_SECONDS = 9;
/** When the last star is lit, as a share of the loop. */
const ALL_LIT = 0.75;
/** Share of each star's turn spent walking to it. The rest is standing on it. */
const WALKING = 0.6;
/** The score picture: at most this many stars, in rows of this many. */
const MOST_STARS_SHOWN = 60;
const STARS_PER_ROW = 20;

export const picture: ModePicture = {
  background: 0x0b0d63,
  accent: STAR_COLOUR,
  draw(g, x, y, radius, time) {
    const turns = Math.min((time % LOOP_SECONDS) / LOOP_SECONDS / ALL_LIT, 1) * STARS.length;
    const places = STARS.map((star) => ({ x: x + star.x * radius, y: y + star.y * radius }));

    // Star `i` is lit at the end of turn `i`.
    const lit = Math.floor(turns);
    g.lineStyle(radius * 0.04, LINE_COLOUR, 1);
    for (let i = 1; i < lit; i += 1) {
      g.lineBetween(places[i - 1]!.x, places[i - 1]!.y, places[i]!.x, places[i]!.y);
    }
    places.forEach((place, i) => {
      const isLit = i < lit;
      g.fillStyle(isLit ? STAR_COLOUR : UNLIT_COLOUR, isLit ? 1 : 0.55);
      drawStar(g, place.x, place.y, radius * (isLit ? 0.17 : 0.1));
    });

    const target = Math.min(lit, places.length - 1);
    const to = places[target]!;
    const from = places[Math.max(target - 1, 0)]!;
    const walked = Math.min((turns - target) / WALKING, 1);
    g.lineStyle(radius * 0.035, PERSON_COLOUR, 1);
    g.strokeCircle(
      from.x + (to.x - from.x) * walked,
      from.y + (to.y - from.y) * walked,
      radius * 0.2,
    );
  },
  /** A star for each star lit, in rows. */
  drawScore(g, { x, y, width, height }, score) {
    const shown = Math.min(score, MOST_STARS_SHOWN);
    const rows = Math.ceil(shown / STARS_PER_ROW);
    if (rows === 0) return;
    const perRow = Math.ceil(shown / rows);
    const step = Math.min(width / (perRow + 0.5), height / rows);
    g.fillStyle(STAR_COLOUR, 1);
    for (let i = 0; i < shown; i += 1) {
      const row = Math.floor(i / perRow);
      const inThisRow = Math.min(perRow, shown - row * perRow);
      drawStar(
        g,
        x + width / 2 + ((i % perRow) - (inThisRow - 1) / 2) * step,
        y + height / 2 + (row - (rows - 1) / 2) * step,
        step * 0.36,
      );
    }
  },
};
