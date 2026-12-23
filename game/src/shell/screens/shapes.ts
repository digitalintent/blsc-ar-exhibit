/** Shapes that several shell screens draw (docs/shell-design.md "Markers"). */
import type { FloorPoint } from "../../calibration.ts";
import { BRAND } from "../../theme.ts";
import type { ScreenView } from "../screens.ts";

/** A person: a navy dot in a navy ring. */
export function drawPerson({ paint, toScreen, pixels }: ScreenView, person: FloorPoint): void {
  const { x, y } = toScreen(person);
  const g = paint.shapes;
  g.fillStyle(BRAND.white, 1);
  g.fillCircle(x, y, pixels(0.13));
  g.lineStyle(pixels(0.022), BRAND.navy, 1);
  g.strokeCircle(x, y, pixels(0.13));
  g.fillStyle(BRAND.navy, 1);
  g.fillCircle(x, y, pixels(0.058));
}

/** A ring that fills clockwise from the top. `share` is 0 to 1. */
export function drawFillingRing(
  { paint, toScreen, pixels }: ScreenView,
  circle: FloorPoint & { radius: number },
  share: number,
  colour: number,
): void {
  const { x, y } = toScreen(circle);
  const g = paint.shapes;
  const width = pixels(0.055);
  const radius = pixels(circle.radius) - width / 2;
  g.lineStyle(width, BRAND.paleNavy, 1);
  g.strokeCircle(x, y, radius);
  if (share <= 0) return;
  g.lineStyle(width, colour, 1);
  g.beginPath();
  g.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI);
  g.strokePath();
}

/** A circle drawn with dashes. */
export function drawDashedCircle(
  { paint, toScreen, pixels }: ScreenView,
  circle: FloorPoint & { radius: number },
  colour: number,
  dashes = 14,
): void {
  const { x, y } = toScreen(circle);
  const g = paint.shapes;
  g.lineStyle(pixels(0.025), colour, 1);
  for (let i = 0; i < dashes; i += 1) {
    const start = (i / dashes) * 2 * Math.PI;
    g.beginPath();
    g.arc(x, y, pixels(circle.radius), start, start + (0.6 / dashes) * 2 * Math.PI);
    g.strokePath();
  }
}
