/** States of matter's picture for the lobby and the intro: a crystal melting and freezing again. */
import type { ModePicture } from "../api.ts";
import type * as Phaser from "phaser";
import { hexLattice, type MatterState } from "./mode.ts";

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

/** How far three people stand from the middle for each state, as a share of the picture. */
const GOAL_SPREAD: Record<MatterState, number> = { solid: 0.21, liquid: 0.42, gas: 0.8 };

/**
 * The goal without words (SH-14): three people moving to where they should
 * be, starting far apart, or together for a gas.
 */
export function drawGoalPicture(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  time: number,
  colour: number,
  target: MatterState,
): void {
  const from = target === "gas" ? GOAL_SPREAD.solid : GOAL_SPREAD.gas;
  // Move for the first half of a 3 second loop, then stay.
  const moved = Math.min((time % 3) / 1.5, 1);
  const eased = moved * moved * (3 - 2 * moved);
  const spread = from + (GOAL_SPREAD[target] - from) * eased;
  g.fillStyle(colour, 1);
  for (let i = 0; i < 3; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
    const reach = (size / 2) * spread;
    g.fillCircle(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, size * 0.09);
  }
}
