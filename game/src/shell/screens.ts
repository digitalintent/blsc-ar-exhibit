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
import type { ModeInfo, ModePicture } from "../modes/api.ts";
import { BRAND, WEIGHT } from "../theme.ts";
import { FINISH_DRAWN_METRES } from "./finish.ts";
import { LINES, type Pose } from "./host/host.ts";
import type { Painter } from "./Painter.ts";
import { attract } from "./screens/attract.ts";
import { lobby } from "./screens/lobby.ts";
import { drawDashedCircle } from "./screens/shapes.ts";
import { tutorial } from "./screens/tutorial.ts";
import type { ShellState } from "./state.ts";
import { WRAP_UP_SECONDS } from "./timings.ts";

/** Everything a screen needs to draw itself. */
export interface ScreenView {
  controller: GameController;
  /** The layer to draw on. */
  paint: Painter;
  people: readonly FloorPoint[];
  /** The floor on the screen, in pixels. */
  floor: { x: number; y: number; width: number; height: number };
  /** The screen's height in pixels. Text sizes are shares of it. */
  height: number;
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
  drawFloor({ controller, paint, floor, height, time, mode, picture }) {
    const id = controller.shell.mode;
    const info = mode(id);
    const look = picture(id);
    const x = floor.x + floor.width / 2;
    const wrap = floor.width * 0.92;
    let y = height * 0.07;
    y += paint.text(info?.name ?? "", x, y, {
      // Long names get smaller type, to stay on one line.
      size: Math.min(height * 0.13, (wrap / Math.max(info?.name.length ?? 1, 1)) * 1.55),
      colour: BRAND.white,
      anchor: "top",
    });
    y += paint.text(info?.instruction ?? "", x, y, {
      size: height * 0.055,
      colour: look.accent,
      weight: WEIGHT.bold,
      wrap,
      anchor: "top",
    });
    const radius = Math.min(floor.width * 0.45, (height * 0.95 - y) / 2);
    look.draw(paint.shapes, x, y + radius, radius, time);
  },
};

const wrapUp: Screen = {
  heading: ({ controller }) => controller.report.result ?? "Well played!",
  says: () => LINES.wrapUp,
  pose: "happy",
  drawFloor({ controller, paint, floor, height }) {
    const { shell, report } = controller;
    const x = floor.x + floor.width / 2;
    // Nothing scored isn't worth showing in big numbers.
    if (report.score && report.score.value > 0) {
      const { label, value } = report.score;
      const y = floor.y + floor.height * 0.4;
      paint.text(String(value), x, y, { size: height * 0.32, colour: BRAND.navy });
      paint.text(label, x, y + height * 0.19, { size: height * 0.06, colour: BRAND.navy });
    } else {
      const y = floor.y + floor.height * 0.4;
      paint.text("Thanks for playing!", x, y, {
        size: height * 0.11,
        colour: BRAND.navy,
        wrap: floor.width * 0.8,
      });
    }
    const y = floor.y + floor.height * 0.84;
    const next = shell.lockedMode === null ? "Back to the games" : "Next go";
    paint.text(next, x, y, { size: height * 0.045, colour: BRAND.navy, weight: WEIGHT.bold });
    drawBar(paint, x, y + height * 0.05, floor.width * 0.6, shell.timeInState / WRAP_UP_SECONDS);
  },
};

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

/** During a game the mode draws the floor. The shell only adds the finish spot. */
const playing: Screen = {
  heading: () => "",
  says: ({ controller }) => controller.report.hostLine ?? LINES.playing,
  pose: "talking",
  drawFloor(view) {
    const { controller, paint, height, toScreen, pixels } = view;
    const spot = controller.finishSpot;
    if (!spot) return;
    const { x, y } = toScreen(spot);
    const g = paint.shapes;
    g.fillStyle(BRAND.black, 0.45); // so the word reads over any game
    g.fillCircle(x, y, pixels(FINISH_DRAWN_METRES));
    drawDashedCircle(view, { ...spot, radius: FINISH_DRAWN_METRES }, BRAND.white, 18);
    const { progress } = controller.finish;
    if (progress > 0) {
      g.lineStyle(pixels(0.04), BRAND.yellow, 1);
      g.beginPath();
      g.arc(x, y, pixels(FINISH_DRAWN_METRES), -Math.PI / 2, -Math.PI / 2 + progress * 2 * Math.PI);
      g.strokePath();
    }
    const size = Math.min(height * 0.042, pixels(0.08));
    paint.text("Finish", x, y, { size, colour: BRAND.white });
  },
};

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
