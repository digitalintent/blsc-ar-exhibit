/**
 * Where the yellow panels and the floor go on the screen (docs/shell-design.md
 * "Layout"). There are two arrangements:
 *
 *   panel    one wide panel on the left, and the floor in the rest with a
 *            margin. Used between games.
 *   strips   a strip on each side, and the floor fitted between them. Used
 *            during the intro and the game (SPEC.md SH-7).
 *
 * `Stage` eases between the two, so people see their marker move with the
 * floor instead of jump. The shell and the modes both read the floor's place
 * from it. No Phaser here.
 */
import type { FloorSize } from "../calibration.ts";
import type { FloorOnScreen, ScreenSize } from "../screen.ts";

export const PANEL_SHARE = 0.31;
export const SMALLEST_STRIP_SHARE = 0.125;
/** Space around the floor beside the panel, as a share of the screen height. */
const MARGIN_SHARE = 1 / 15;
const EASE_SECONDS = 0.6;

export interface Layout {
  /** Widths of the yellow areas on the left and right, in pixels. */
  left: number;
  right: number;
  floor: FloorOnScreen;
}

export function panelLayout(floor: FloorSize, screen: ScreenSize): Layout {
  const left = screen.width * PANEL_SHARE;
  const margin = screen.height * MARGIN_SHARE;
  return {
    left,
    right: 0,
    floor: fitInto(floor, {
      x: left + margin,
      y: margin,
      width: screen.width - left - 2 * margin,
      height: screen.height - 2 * margin,
    }),
  };
}

export function stripsLayout(floor: FloorSize, screen: ScreenSize): Layout {
  const strip = screen.width * SMALLEST_STRIP_SHARE;
  const fit = fitInto(floor, {
    x: strip,
    y: 0,
    width: screen.width - 2 * strip,
    height: screen.height,
  });
  // The strips take all the width the floor doesn't need.
  return { left: fit.left, right: fit.left, floor: fit };
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The largest centred, unstretched fit of the floor in a rectangle. */
function fitInto(floor: FloorSize, area: Rect): FloorOnScreen {
  const scale = Math.max(0, Math.min(area.width / floor.width, area.height / floor.height));
  return {
    scale,
    left: area.x + (area.width - floor.width * scale) / 2,
    top: area.y + (area.height - floor.height * scale) / 2,
  };
}

export class Stage {
  layout: Layout = { left: 0, right: 0, floor: { scale: 0, left: 0, top: 0 } };
  /** 0 is the panel arrangement, 1 is strips, and in between is on the way. */
  strips = 0;
  private progress = 0;

  /** Call every frame, before anything is drawn. */
  update(wantStrips: boolean, floor: FloorSize, screen: ScreenSize, dt: number): void {
    const step = (wantStrips ? dt : -dt) / EASE_SECONDS;
    this.progress = Math.min(Math.max(this.progress + step, 0), 1);
    this.strips = this.progress * this.progress * (3 - 2 * this.progress); // slow start and end
    const from = panelLayout(floor, screen);
    const to = stripsLayout(floor, screen);
    this.layout = {
      left: mix(from.left, to.left, this.strips),
      right: mix(from.right, to.right, this.strips),
      floor: {
        scale: mix(from.floor.scale, to.floor.scale, this.strips),
        left: mix(from.floor.left, to.floor.left, this.strips),
        top: mix(from.floor.top, to.floor.top, this.strips),
      },
    };
  }
}

/** Part of the way from one number to another: share 0 is `from`, 1 is `to`. */
export function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}
