/**
 * Base class for every mode's Phaser scene. See `api.ts` for how to write a
 * mode.
 *
 * It gives the scene, each frame:
 *   - `this.people`: everyone on the floor, in metres,
 *   - `this.floorSize`: the floor's width and height in metres,
 *   - `this.modeTime`: seconds since the mode started or was reset,
 * and helpers to turn metres into screen pixels.
 *
 * Subclasses write `create()` and `updateMode(dt)`. Don't override Phaser's
 * `update()`: this class uses it to fill in the values above.
 */
import * as Phaser from "phaser";
import type { FloorPoint, FloorSize } from "../calibration.ts";
import type { Floor } from "../floor.ts";
import { fitFloor, floorToScreen, type FloorOnScreen, type ScreenPoint } from "../screen.ts";

/** What the game passes to a mode scene when it starts. */
export interface ModeSceneData {
  floor: Floor;
}

/**
 * Longest frame we pass on, in seconds. If the browser tab was hidden the
 * gap can be minutes; timers shouldn't all fire at once when it comes back.
 */
const MAX_FRAME_SECONDS = 0.1;

export abstract class ModeScene extends Phaser.Scene {
  /** Everyone on the floor this frame, in metres. */
  protected people: readonly FloorPoint[] = [];
  /** The floor size in metres. */
  protected floorSize: FloorSize = { width: 1, height: 1 };
  /** Seconds since this mode started or was last reset. */
  protected modeTime = 0;

  private floor!: Floor;
  private fit: FloorOnScreen = { scale: 0, left: 0, top: 0 };

  /** Called by Phaser before `create()`, on every start and reset. */
  init(data: ModeSceneData): void {
    this.floor = data.floor;
    this.modeTime = 0;
    this.refresh();
  }

  /** The mode's own per-frame work. `dt` is seconds since the last frame. */
  abstract updateMode(dt: number): void;

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(Math.max(deltaMs / 1000, 0), MAX_FRAME_SECONDS);
    this.modeTime += dt;
    this.refresh();
    this.updateMode(dt);
  }

  /** A floor position (metres) as a screen position (pixels). */
  protected toScreen(point: FloorPoint): ScreenPoint {
    return floorToScreen(point, this.fit);
  }

  /** A length on the floor (metres) in screen pixels. */
  protected metresToPixels(metres: number): number {
    return metres * this.fit.scale;
  }

  /** The floor rectangle on screen, in pixels. */
  protected floorOnScreen(): { x: number; y: number; width: number; height: number } {
    return {
      x: this.fit.left,
      y: this.fit.top,
      width: this.metresToPixels(this.floorSize.width),
      height: this.metresToPixels(this.floorSize.height),
    };
  }

  private refresh(): void {
    this.people = this.floor.people(Date.now() / 1000);
    this.floorSize = this.floor.size;
    this.fit = fitFloor(this.floorSize, { width: this.scale.width, height: this.scale.height });
  }
}
