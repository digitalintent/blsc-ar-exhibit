/** States of matter's picture for the lobby and the intro: a crystal melting and freezing again. */
import type { ModePicture } from "../api.ts";
import { hexLattice } from "./mode.ts";

const SOLID_COLOUR = 0xd8f4ff;
const BOND_COLOUR = 0x8fb4cf;
const LOOP_SECONDS = 8;
/** How far apart particles are, as a share of the circle's radius. */
const TIGHT = 0.24;
const LOOSE = 0.33;

const PARTICLES = hexLattice(19);
/** Pairs next to each other in the crystal, joined by a bond while it's solid. */
const BONDS = PARTICLES.flatMap((a, i) =>
  PARTICLES.slice(i + 1)
    .filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < 1.1)
    .map((b) => [a, b] as const),
);

export const picture: ModePicture = {
  background: 0x132433,
  accent: 0x7cc4ff,
  draw(g, x, y, radius, time) {
    const spread = 0.5 - 0.5 * Math.cos((time / LOOP_SECONDS) * 2 * Math.PI);
    const gap = radius * (TIGHT + (LOOSE - TIGHT) * spread);
    g.lineStyle(radius * 0.025, BOND_COLOUR, Math.max(0, 1 - 2 * spread));
    for (const [a, b] of BONDS) {
      g.lineBetween(x + a.x * gap, y + a.y * gap, x + b.x * gap, y + b.y * gap);
    }
    g.fillStyle(SOLID_COLOUR, 1);
    for (const particle of PARTICLES) {
      g.fillCircle(x + particle.x * gap, y + particle.y * gap, radius * 0.06);
    }
  },
};
