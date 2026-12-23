/**
 * What the shell shows on the floor area in each state, and the heading and
 * speech bubble beside it (docs/shell-design.md "Screens"). `ShellScene.ts`
 * calls these every frame and draws the yellow panels and the host.
 *
 * The attract, tutorial and lobby screens are bigger, so each has its own
 * file in `screens/`.
 */
import type { FloorPoint } from "../calibration.ts";
import type { GameController } from "../controller.ts";
import type { Box, ModeInfo, ModePicture, ModeReport } from "../modes/api.ts";
import type { ScreenSize } from "../screen.ts";
import { BRAND, WEIGHT } from "../theme.ts";
import type { Ranked } from "./best.ts";
import { LINES, type Pose } from "./host/host.ts";
import type { Painter } from "./Painter.ts";
import { attract } from "./screens/attract.ts";
import { lobby } from "./screens/lobby.ts";
import { tutorial } from "./screens/tutorial.ts";
import type { ShellState } from "./state.ts";
import { LEAVING_SECONDS, WRAP_UP_SECONDS } from "./timings.ts";

/** Everything a screen needs to draw itself. */
export interface ScreenView {
  controller: GameController;
  /** The layer to draw on. */
  paint: Painter;
  people: readonly FloorPoint[];
  /** The floor on the screen, in pixels. */
  floor: { x: number; y: number; width: number; height: number };
  screen: ScreenSize;
  /** Sizes are shares of this, in pixels. See `floorUnit` in `layout.ts`. */
  unit: number;
  /** Seconds since this screen appeared. */
  time: number;
  dt: number;
  toScreen(point: FloorPoint): { x: number; y: number };
  pixels(metres: number): number;
  mode(id: string | null): ModeInfo | undefined;
  picture(id: string | null): ModePicture;
}

export interface Screen {
  heading: (view: ScreenView) => string;
  says: (view: ScreenView) => string;
  pose: Pose;
  drawFloor: (view: ScreenView) => void;
}

const intro: Screen = {
  heading: () => "",
  says: () => LINES.intro,
  pose: "talking",
  drawFloor({ controller, paint, floor, unit, time, mode, picture }) {
    const id = controller.shell.mode;
    const info = mode(id);
    const look = picture(id);
    const x = floor.x + floor.width / 2;
    const wrap = floor.width * 0.92;
    let y = floor.y + unit * 0.07;
    y += paint.text(info?.name ?? "", x, y, {
      // Long names get smaller type, to stay on one line.
      size: Math.min(unit * 0.13, (wrap / Math.max(info?.name.length ?? 1, 1)) * 1.55),
      colour: BRAND.white,
      anchor: "top",
    });
    y += paint.text(info?.instruction ?? "", x, y, {
      size: unit * 0.055,
      colour: look.accent,
      weight: WEIGHT.bold,
      wrap,
      anchor: "top",
    });
    const radius = Math.min(floor.width * 0.45, (floor.y + floor.height - unit * 0.05 - y) / 2);
    look.draw(paint.shapes, x, y + radius, radius, time);
  },
};

const wrapUp: Screen = {
  heading: ({ controller }) => controller.report.result ?? "Well played!",
  says: ({ controller: { entry } }) => (entry ? LINES.wrapUpTeam(entry.team) : LINES.wrapUp),
  pose: "happy",
  drawFloor(view) {
    const { controller, paint, floor, unit, picture } = view;
    const { shell, report, entry, best } = controller;
    const x = floor.x + floor.width / 2;
    const width = Math.min(floor.width * 0.86, unit);
    const board = shell.mode === null ? [] : best.board(shell.mode, entry);
    // A group outside the top three adds a fourth row. Leave room for its pictures.
    const row = unit * (board.length > 3 ? 0.08 : 0.1);
    let y = floor.y + floor.height * 0.06;
    if (board.length > 0) {
      const size = unit * 0.052;
      paint.text("Best today", x, y, { size, colour: BRAND.navy, anchor: "top" });
      y += size * 1.7;
      for (const ranked of board) {
        const mine = ranked.team === entry?.team;
        drawRow(paint, ranked, mine, { x: x - width / 2, y, width, height: row });
        y += row * 1.12;
      }
    }

    // The score as pictures, in whatever room the board leaves.
    const drawScore = picture(shell.mode).drawScore;
    const bottom = floor.y + floor.height * 0.8;
    const box = { x: x - width / 2, y: y + row * 0.15, width, height: 0 };
    box.height = Math.min(bottom - box.y, row * 1.8);
    const roomToDraw = entry !== null && box.height > row * 0.6;
    if (roomToDraw && report.rounds) {
      drawRoundResults(paint, report, box, picture(shell.mode));
    } else if (roomToDraw && drawScore) {
      paint.shapes.fillStyle(picture(shell.mode).background, 1);
      paint.shapes.fillRect(box.x, box.y, box.width, box.height);
      drawScore(paint.shapes, box, report.score?.value ?? 0);
    } else if (board.length === 0) {
      const size = unit * 0.11;
      const middle = floor.y + floor.height * 0.4;
      const wrap = floor.width * 0.8;
      paint.text("Thanks for playing!", x, middle, { size, colour: BRAND.navy, wrap });
    }

    y = floor.y + floor.height * 0.87;
    const next = shell.lockedMode === null ? "Back to the games" : "Next go";
    paint.text(next, x, y, { size: unit * 0.045, colour: BRAND.navy, weight: WEIGHT.bold });
    drawBar(paint, x, y + unit * 0.05, floor.width * 0.6, shell.timeInState / WRAP_UP_SECONDS);
  },
};

/**
 * A disc for each round (SPEC.md SH-14): lit with a tick if the group made it,
 * an empty ring if not, with what the round was underneath.
 */
function drawRoundResults(
  paint: Painter,
  { rounds = [], round }: ModeReport,
  { x, y, width, height }: Box,
  look: ModePicture,
): void {
  const g = paint.shapes;
  g.fillStyle(look.background, 1);
  g.fillRect(x, y, width, height);
  const count = Math.max(round?.of ?? 0, rounds.length);
  const made = rounds.filter((result) => result.made).length;
  paint.text(`You made ${made} of ${count}`, x + width / 2, y + height * 0.2, {
    size: height * 0.24,
    colour: BRAND.white,
  });
  const step = width / count;
  const radius = Math.min(step * 0.36, height * 0.2);
  const middle = y + height * 0.56;
  for (let i = 0; i < count; i += 1) {
    const at = x + (i + 0.5) * step;
    const result = rounds[i]; // none if the group left before it
    if (result?.made) {
      g.fillStyle(BRAND.yellow, 1);
      g.fillCircle(at, middle, radius);
      drawTick(paint, at, middle, radius);
    } else {
      g.lineStyle(radius * 0.14, BRAND.paleNavy, 0.6);
      g.strokeCircle(at, middle, radius * 0.93);
    }
    if (result) {
      const words = { size: height * 0.17, colour: BRAND.white, weight: WEIGHT.bold };
      paint.text(result.label, at, y + height * 0.87, words);
    }
  }
}

function drawTick(paint: Painter, x: number, y: number, radius: number): void {
  const g = paint.shapes;
  g.lineStyle(radius * 0.26, BRAND.navy, 1);
  g.beginPath();
  g.moveTo(x - radius * 0.45, y + radius * 0.02);
  g.lineTo(x - radius * 0.1, y + radius * 0.38);
  g.lineTo(x + radius * 0.48, y - radius * 0.34);
  g.strokePath();
}

/** One team on today's best: place, name and score. The group's own is yellow. */
function drawRow(
  paint: Painter,
  { place, team, score }: Ranked,
  mine: boolean,
  { x, y, width, height }: Box,
): void {
  paint.shapes.fillStyle(mine ? BRAND.yellow : BRAND.paleNavy, 1);
  paint.shapes.fillRect(x, y, width, height);
  const middle = y + height / 2;
  const words = { size: height * 0.52, colour: BRAND.navy };
  paint.text(String(place), x + height * 0.5, middle, words);
  paint.text(`Team ${team}`, x + height * 1.1, middle, { ...words, align: "left" });
  paint.text(String(score), x + width - height * 0.75, middle, words);
}

const cameraLost: Screen = {
  heading: () => "One moment",
  says: () => LINES.cameraLost,
  pose: "asleep",
  /** A closed eye. */
  drawFloor({ paint, floor }) {
    const x = floor.x + floor.width / 2;
    const y = floor.y + floor.height * 0.35;
    const size = floor.width * 0.24;
    const g = paint.shapes;
    const thick = size * 0.1;
    const lid = (from: number, to: number, radius: number) => {
      g.beginPath();
      g.arc(x, y, radius, from, to);
      g.strokePath();
    };
    g.lineStyle(thick, BRAND.navy, 1);
    lid(Math.PI * 0.15, Math.PI * 0.85, size);
    g.fillStyle(BRAND.navy, 1);
    for (const angle of [0.15, 0.85]) {
      g.fillCircle(
        x + Math.cos(angle * Math.PI) * size,
        y + Math.sin(angle * Math.PI) * size,
        thick / 2,
      );
    }
    for (const angle of [0.25, 0.42, 0.58, 0.75]) {
      const [cos, sin] = [Math.cos(angle * Math.PI), Math.sin(angle * Math.PI)];
      g.lineBetween(
        x + cos * size * 1.12,
        y + sin * size * 1.12,
        x + cos * size * 1.4,
        y + sin * size * 1.4,
      );
    }
  },
};

/** During a game the mode draws the floor. The shell only speaks up if everyone leaves. */
const playing: Screen = {
  heading: () => "",
  says: ({ controller }) =>
    controller.shell.leavingIn === null
      ? (controller.report.hostLine ?? LINES.playing)
      : LINES.leaving,
  pose: "talking",
  drawFloor(view) {
    const { leavingIn } = view.controller.shell;
    if (leavingIn !== null) drawLeaving(view, leavingIn);
  },
};

/** The paused game, dimmed, under a big clock that empties (SPEC.md SH-8). */
function drawLeaving({ paint, floor, screen, unit }: ScreenView, secondsLeft: number): void {
  const g = paint.shapes;
  g.fillStyle(BRAND.black, 0.65);
  g.fillRect(0, 0, screen.width, screen.height); // the strips are drawn above this
  const x = floor.x + floor.width / 2;
  const y = floor.y + floor.height / 2;
  const radius = unit * 0.2;
  const line = radius * 0.16;
  g.lineStyle(line, BRAND.white, 0.25);
  g.strokeCircle(x, y, radius);
  g.lineStyle(line, BRAND.yellow, 1);
  g.beginPath();
  const share = secondsLeft / LEAVING_SECONDS;
  g.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI);
  g.strokePath();
  const size = unit * 0.2;
  paint.text(String(Math.ceil(secondsLeft)), x, y, { size, colour: BRAND.white });
  const words = { colour: BRAND.white, wrap: floor.width * 0.92 };
  paint.text("Still playing?", x, y - unit * 0.33, { ...words, size: unit * 0.1 });
  paint.text("Step back on to carry on", x, y + unit * 0.31, { ...words, size: unit * 0.055 });
}

export const SCREENS: Record<ShellState, Screen> = {
  attract,
  tutorial,
  lobby,
  intro,
  playing,
  wrap_up: wrapUp,
  camera_lost: cameraLost,
};

/** A bar that fills up, showing how long until something happens. */
export function drawBar(paint: Painter, x: number, y: number, width: number, share: number): void {
  const height = width * 0.045;
  const filled = Math.max(height, width * Math.min(Math.max(share, 0), 1));
  paint.shapes.fillStyle(BRAND.paleNavy, 1);
  paint.shapes.fillRoundedRect(x - width / 2, y - height / 2, width, height, height / 2);
  paint.shapes.fillStyle(BRAND.navy, 1);
  paint.shapes.fillRoundedRect(x - width / 2, y - height / 2, filled, height, height / 2);
}
