/**
 * The lobby screen (SPEC.md SH-5, SH-6): a circle for each game showing its
 * world, and the red ring's spot. The rules are in `../lobby.ts`. On the
 * floor, red is only for the person who is choosing.
 */
import type { FloorPoint } from "../../calibration.ts";
import type { ModeInfo } from "../../modes/api.ts";
import { BRAND, WEIGHT } from "../../theme.ts";
import type { Circle } from "../dwell.ts";
import { LINES } from "../host/host.ts";
import { GAME_RADIUS_METRES, lobbyPlaces } from "../lobby.ts";
import { drawBar, type Screen, type ScreenView } from "../screens.ts";
import { drawDashedCircle, drawFillingRing, drawPerson } from "./shapes.ts";

/** The ring in words, for anyone who can't see red. */
const RING_LABEL = "P1";

export const lobby: Screen = {
  heading: ({ controller }) => (controller.shell.floorChoices ? "Pick a game" : "Next game"),
  says: ({ controller }) => {
    if (!controller.shell.floorChoices) return LINES.lobbyWithoutCircles;
    return controller.lobby.ring.position ? LINES.lobbyChoose : LINES.lobbyGetRing;
  },
  pose: "talking",
  drawFloor(view) {
    if (view.controller.shell.floorChoices) drawChoices(view);
    else drawNextGame(view);
  },
};

function drawChoices(view: ScreenView): void {
  const { controller, people, paint, unit, toScreen, pixels } = view;
  const games = controller.lobbyModes;
  const places = lobbyPlaces(games.length, controller.floor.size);
  const { ring } = controller.lobby;

  places.games.forEach((circle, i) => {
    const game = games[i]!;
    drawFillingRing(
      view,
      { ...circle, radius: circle.radius + 0.045 },
      controller.lobby.progress(game.id),
      BRAND.red,
    );
    drawGame(view, game, circle);
  });

  if (!ring.position) {
    drawDashedCircle(view, places.spot, BRAND.red);
    const label = toScreen({ x: places.spot.x, y: places.spot.y + places.spot.radius });
    paint.text("Red ring", label.x, label.y + unit * 0.032, {
      size: unit * 0.042,
      colour: BRAND.navy,
    });
  }

  for (const person of people) if (!isAt(person, ring.position)) drawPerson(view, person);
  if (ring.position) {
    const { x, y } = toScreen(ring.position);
    const g = paint.shapes;
    g.fillStyle(BRAND.white, 1);
    g.fillCircle(x, y, pixels(0.16));
    g.lineStyle(pixels(0.04), BRAND.red, 1);
    g.strokeCircle(x, y, pixels(0.145));
    paint.text(RING_LABEL, x, y, { size: pixels(0.1), colour: BRAND.red });
  }
}

/** A game's world in a circle, with its name. Faded if it needs more people. */
function drawGame(view: ScreenView, game: ModeInfo, circle: Circle): void {
  const { controller, paint, unit, time, toScreen, pixels, picture } = view;
  const { x, y } = toScreen(circle);
  const radius = pixels(circle.radius) * 0.98;
  const look = picture(game.id);
  const g = paint.shapes;
  g.fillStyle(look.background, 1);
  g.fillCircle(x, y, radius);
  look.draw(g, x, y, radius, time);
  if (!controller.shell.canChoose(game.id)) {
    g.fillStyle(BRAND.white, 0.55);
    g.fillCircle(x, y, radius * 1.01);
  }

  const labelY = y + pixels(circle.radius + 0.12);
  // Smaller names under smaller circles, so they don't run into each other.
  const small = Math.min(circle.radius / GAME_RADIUS_METRES, 1) ** 0.5;
  paint.text(game.name, x, labelY, { size: unit * 0.043 * small, colour: BRAND.navy });
  const fewest = game.fewestPeople ?? 1;
  if (fewest > 1) {
    paint.text(`${fewest} or more people`, x, labelY + unit * 0.045, {
      size: unit * 0.037 * small,
      colour: BRAND.navy,
      weight: WEIGHT.bold,
    });
  }
}

/** Choosing is turned off: show the game that's about to start. */
function drawNextGame(view: ScreenView): void {
  const { controller, people, paint, floor, unit } = view;
  const { shell } = controller;
  const next = controller.lobbyModes.find((mode) => mode.id === shell.nextGame);
  for (const person of people) drawPerson(view, person);
  if (!next) return;
  const { width, height: depth } = controller.floor.size;
  drawGame(view, next, { x: width / 2, y: depth * 0.38, radius: Math.min(width, depth) * 0.3 });
  const y = floor.y + floor.height * 0.93;
  const share = shell.timeInState / shell.lobbySeconds;
  drawBar(paint, floor.x + floor.width / 2, y, unit * 0.5, share);
}

function isAt(person: FloorPoint, place: FloorPoint | null): boolean {
  return place !== null && Math.hypot(person.x - place.x, person.y - place.y) < 0.01;
}
