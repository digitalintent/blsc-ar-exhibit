/**
 * Where the yellow panels and the floor go on the screen (docs/shell-design.md
 * "Layout"). There are two arrangements:
 *
 *   panel    one wide panel on the left, and the floor in the rest with a
 *            margin. Used between games.
 *   strips   a strip on each side, and the floor fitted between them. Used
 *            during the intro and the game (SPEC.md SH-7).
 *
 * While the camera view is on, the right strip is wide enough for its picture, so
 * the picture never covers the game.
 *
 * A guide, such as how it works, has the whole screen: the strips slide away
 * and the floor is fitted into all of it.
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

/**
 * SIZES
 *
 * Words and logos are sized as shares of a "unit", which is the screen's
 * height in pixels on a 16:9 screen with a floor of about 4:3. When something
 * has less room than that, its unit shrinks to match, so everything gets
 * smaller together instead of overlapping.
 */

/** For the yellow panel, whose width is a share of the screen's. */
export function screenUnit(screen: ScreenSize): number {
  return Math.min(screen.height, (screen.width * 9) / 16);
}

/** For what the shell draws on the floor area, which is this many pixels big. */
export function floorUnit(floor: { width: number; height: number }, screen: ScreenSize): number {
  return Math.min(screenUnit(screen), floor.width / 1.05, floor.height / 0.81);
}

/** For the words in a strip this wide. */
export function stripUnit(strip: number, screen: ScreenSize): number {
  return Math.min(screen.height, strip / 0.26);
}

export interface Layout {
  /** Widths of the yellow areas on the left and right, in pixels. */
  left: number;
  right: number;
  floor: FloorOnScreen;
}

export function panelLayout(floor: FloorSize, screen: ScreenSize): Layout {
  const left = screen.width * PANEL_SHARE;
  const margin = screenUnit(screen) * MARGIN_SHARE;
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

/** @param picture The width the camera view picture needs on the right, or 0. */
export function stripsLayout(floor: FloorSize, screen: ScreenSize, picture = 0): Layout {
  const left = screen.width * SMALLEST_STRIP_SHARE;
  const right = Math.max(left, picture);
  const fit = fitInto(floor, {
    x: left,
    y: 0,
    width: screen.width - left - right,
    height: screen.height,
  });
  // The strips take all the width the floor doesn't need.
  const floorRight = fit.left + floor.width * fit.scale;
  return { left: fit.left, right: screen.width - floorRight, floor: fit };
}

/** No yellow at all. */
export function wholeScreenLayout(floor: FloorSize, screen: ScreenSize): Layout {
  return { left: 0, right: 0, floor: fitInto(floor, { x: 0, y: 0, ...screen }) };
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
  /** How far the strips have slid away for a guide, 0 to 1. */
  whole = 0;
  private wholeProgress = 0;
  private progress = 0;
  /** How far the strips have made room for the camera view picture, 0 to 1. */
  private room = 0;
  private picture = 0;

  /**
   * Call every frame, before anything is drawn. `picture` is the width the
   * camera view needs on the right, or 0 while it's off. `wholeScreen` is for
   * a guide.
   */
  update(
    wantStrips: boolean,
    floor: FloorSize,
    screen: ScreenSize,
    dt: number,
    { picture = 0, wholeScreen = false } = {},
  ): void {
    this.progress = towards(this.progress, wantStrips, dt);
    this.strips = ease(this.progress);
    this.room = towards(this.room, picture > 0, dt);
    if (picture > 0) this.picture = picture; // kept while it closes again
    const from = panelLayout(floor, screen);
    const plain = stripsLayout(floor, screen);
    const to = mixLayouts(plain, stripsLayout(floor, screen, this.picture), ease(this.room));
    const beside = mixLayouts(from, to, this.strips);
    this.wholeProgress = towards(this.wholeProgress, wholeScreen, dt);
    this.whole = ease(this.wholeProgress);
    this.layout = mixLayouts(beside, wholeScreenLayout(floor, screen), this.whole);
  }
}

function towards(progress: number, on: boolean, dt: number): number {
  return Math.min(Math.max(progress + (on ? dt : -dt) / EASE_SECONDS, 0), 1);
}

/** Slow at the start and the end. */
function ease(share: number): number {
  return share * share * (3 - 2 * share);
}

function mixLayouts(from: Layout, to: Layout, share: number): Layout {
  return {
    left: mix(from.left, to.left, share),
    right: mix(from.right, to.right, share),
    floor: {
      scale: mix(from.floor.scale, to.floor.scale, share),
      left: mix(from.floor.left, to.floor.left, share),
      top: mix(from.floor.top, to.floor.top, share),
    },
  };
}

/** Part of the way from one number to another: share 0 is `from`, 1 is `to`. */
export function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}
