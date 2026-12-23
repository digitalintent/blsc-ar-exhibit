/**
 * The tutorial screen (SPEC.md SH-3): everyone's marker leaves a short
 * trail, so it's clear that it follows them, and a circle fills while someone
 * stands in it. The rules are in `../tutorial.ts`.
 */
import type { FloorPoint } from "../../calibration.ts";
import { BRAND } from "../../theme.ts";
import { LINES } from "../host/host.ts";
import type { Screen, ScreenView } from "../screens.ts";
import { tutorialCircles } from "../tutorial.ts";
import { drawDashedCircle, drawFillingRing, drawPerson } from "./shapes.ts";

/** How often everyone drops a dot, and how long it takes to fade, in seconds. */
const DROP_EVERY = 0.15;
const TRAIL_SECONDS = 0.9;

/** Dots dropped where people have been. They don't say who was there. */
let trail: { at: FloorPoint; age: number }[] = [];
let sinceDrop = 0;

export const tutorial: Screen = {
  heading: () => "That dot is you",
  says: ({ controller }) =>
    controller.shell.floorChoices ? LINES.tutorial : LINES.tutorialWithoutCircles,
  pose: "talking",
  drawFloor(view) {
    const { controller, people } = view;
    if (controller.shell.floorChoices) drawCircles(view);
    drawTrail(view);
    for (const person of people) drawPerson(view, person);
  },
};

function drawCircles(view: ScreenView): void {
  const { controller, paint, height, toScreen, pixels, time } = view;
  const { practice, skip } = tutorialCircles(controller.floor.size);
  const { progress } = controller.tutorial.practice;

  // It swells gently until someone stands in it, to draw them over.
  const swell = progress > 0 ? 0 : 0.02 * Math.sin(time * 3);
  drawFillingRing(view, { ...practice, radius: practice.radius + swell }, progress, BRAND.navy);
  const label = toScreen({ x: practice.x, y: practice.y + practice.radius });
  paint.text("Stand here", label.x, label.y + height * 0.04, {
    size: height * 0.05,
    colour: BRAND.navy,
  });

  const middle = toScreen(skip);
  const skipping = controller.tutorial.skip.progress;
  const g = paint.shapes;
  g.fillStyle(BRAND.paleNavy, 1);
  g.fillCircle(middle.x, middle.y, pixels(skip.radius));
  if (skipping > 0)
    drawFillingRing(view, { ...skip, radius: skip.radius + 0.06 }, skipping, BRAND.navy);
  else drawDashedCircle(view, skip, BRAND.navy);
  paint.text("Skip", middle.x, middle.y, { size: height * 0.042, colour: BRAND.navy });
}

function drawTrail({ paint, people, dt, time, toScreen, pixels }: ScreenView): void {
  if (time < dt * 1.5) trail = []; // left over from the last group
  sinceDrop += dt;
  for (const dot of trail) dot.age += dt;
  trail = trail.filter((dot) => dot.age < TRAIL_SECONDS);
  if (sinceDrop >= DROP_EVERY) {
    sinceDrop = 0;
    trail.push(...people.map((at) => ({ at, age: 0 })));
  }
  for (const { at, age } of trail) {
    const strength = 1 - age / TRAIL_SECONDS;
    const { x, y } = toScreen(at);
    paint.shapes.fillStyle(BRAND.navy, 0.6 * strength);
    paint.shapes.fillCircle(x, y, pixels(0.015 + 0.025 * strength));
  }
}
