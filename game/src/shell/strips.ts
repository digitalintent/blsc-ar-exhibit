/**
 * The strips beside the floor during a game (SPEC.md SH-7): the goal on the
 * left above the host, and the time, score and round on the right above the
 * BLSC microscope. The mode reports what to show, and leaves out what it
 * doesn't have.
 */
import type { GameController } from "../controller.ts";
import type { ModeReport } from "../modes/api.ts";
import type { ScreenSize } from "../screen.ts";
import { BRAND, WEIGHT } from "../theme.ts";
import type { Layout } from "./layout.ts";
import type { Painter } from "./Painter.ts";
import { PICTURES } from "./pictures.ts";

export function drawStrips(
  paint: Painter,
  controller: GameController,
  layout: Layout,
  screen: ScreenSize,
  /** Seconds since the game started showing, for moving pictures. */
  seconds: number,
): void {
  const { height } = screen;
  const strip = layout.right;
  const x = screen.width - strip / 2;

  // The file has empty space round the microscope. The full picture is this tall.
  const logo = Math.min(height * 0.21, strip * 0.95);
  const { key } = PICTURES.microscope;
  paint.image(key, x, height * 0.975 - logo / 2, logo * paint.aspect(key), logo);
  if (controller.shell.state !== "playing") return;

  const { goal, time, score, round } = controller.report;
  if (goal) drawGoal(paint, goal, layout.left, height, seconds);

  // Leave out what the mode doesn't have, and close the gap.
  let y = height * 0.05;
  if (time) {
    drawTimer(paint, time, x, y + strip * 0.39, strip * 0.39);
    y += strip * 0.78 + height * 0.05;
  }
  if (score) {
    y += paint.text(score.label, x, y, label(height));
    y += paint.text(String(score.value), x, y - height * 0.01, {
      size: height * 0.1,
      colour: BRAND.navy,
      anchor: "top",
    });
    y += height * 0.02;
  }
  if (round) {
    y += paint.text("Round", x, y, label(height));
    drawRounds(paint, round, x, y + height * 0.025, strip);
  }
}

function label(height: number) {
  return {
    size: height * 0.044,
    colour: BRAND.navy,
    weight: WEIGHT.bold,
    anchor: "top" as const,
  };
}

function drawGoal(
  paint: Painter,
  goal: NonNullable<ModeReport["goal"]>,
  strip: number,
  height: number,
  seconds: number,
): void {
  const x = strip / 2;
  let y = height * 0.05;
  if (goal.small) y += paint.text(goal.small, x, y, label(height)) - height * 0.01;
  // As big as its longest word allows.
  const longest = Math.max(...goal.big.split(" ").map((word) => word.length), 1);
  y += paint.text(goal.big, x, y, {
    size: Math.min(height * 0.1, (strip * 0.9) / (longest * 0.62)),
    colour: BRAND.navy,
    wrap: strip,
    anchor: "top",
  });
  const size = Math.min(strip * 0.8, height * 0.22);
  goal.picture?.(paint.shapes, x, y + size / 2, size, seconds, BRAND.navy);
}

/** A clock face that empties, with the seconds in the middle. */
function drawTimer(
  paint: Painter,
  time: { left: number; total: number },
  x: number,
  y: number,
  radius: number,
): void {
  const share = Math.min(Math.max(time.left / time.total, 0), 1);
  const g = paint.shapes;
  const width = radius * 0.22;
  g.fillStyle(BRAND.white, 1);
  g.fillCircle(x, y, radius);
  g.lineStyle(width, BRAND.navy, 1);
  g.beginPath();
  g.arc(x, y, radius - width / 2, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI);
  g.strokePath();
  const words = clockWords(time.left);
  const size = radius * (words.length > 2 ? 0.62 : 0.95);
  paint.text(words, x, y, { size, colour: BRAND.navy });
}

/** Seconds left as a visitor reads them: "2:59", then "45". */
export function clockWords(seconds: number): string {
  const whole = Math.max(Math.ceil(seconds), 0);
  if (whole < 60) return String(whole);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** A dot for each round, filled up to the one being played. */
function drawRounds(
  paint: Painter,
  round: { number: number; of: number },
  x: number,
  y: number,
  strip: number,
): void {
  const g = paint.shapes;
  const step = Math.min(strip / (round.of + 0.4), strip * 0.18);
  for (let i = 0; i < round.of; i += 1) {
    const at = x + (i - (round.of - 1) / 2) * step;
    g.fillStyle(BRAND.navy, 1);
    if (i < round.number) g.fillCircle(at, y, step * 0.4);
    g.lineStyle(step * 0.12, BRAND.navy, 1);
    g.strokeCircle(at, y, step * 0.36);
  }
}
