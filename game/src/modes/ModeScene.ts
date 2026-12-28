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
 * Subclasses write `create()` and `updateMode(dt)`, and usually `report()`,
 * which tells the shell what to show in the strips beside the floor. Don't override Phaser's
 * `update()`: this class uses it to fill in the values above.
 */
import * as Phaser from "phaser";
import type { FloorPoint, FloorSize, Matrix3 } from "../calibration.ts";
import type { ExplainView } from "../explain.ts";
import type { Floor } from "../floor.ts";
import type { Stage } from "../shell/layout.ts";
import type { SoundPlayer } from "../sounds/player.ts";
import { floorToScreen, type FloorOnScreen, type ScreenPoint } from "../screen.ts";
import type { ModeReport } from "./api.ts";

/** What the game passes to a mode scene when it starts. */
export interface ModeSceneData {
  floor: Floor;
  /** Where the shell has put the floor on the screen. */
  stage: Stage;
  /** What the computer sees. It has pictures only while a guide is showing (`ModeInfo.guide`). */
  explain: ExplainView;
  /** Plays the mode's sounds. */
  sounds: SoundPlayer;
  /** Called every frame with what the shell should show. */
  onReport: (report: ModeReport) => void;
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
  /** For playing sounds. Decide when in a class without Phaser, so it can be tested. */
  protected sounds!: SoundPlayer;

  /** For guides: what the computer sees. */
  protected explain!: ExplainView;

  private floor!: Floor;
  private stage!: Stage;
  private onReport!: ModeSceneData["onReport"];
  private fit: FloorOnScreen = { scale: 0, left: 0, top: 0 };

  /** Called by Phaser before `create()`, on every start and reset. */
  init(data: ModeSceneData): void {
    this.floor = data.floor;
    this.stage = data.stage;
    this.explain = data.explain;
    this.sounds = data.sounds;
    this.onReport = data.onReport;
    this.modeTime = 0;
    this.refresh();
  }

  /** The mode's own per-frame work. `dt` is seconds since the last frame. */
  abstract updateMode(dt: number): void;

  /** What the shell should show now: goal, time, score, and when the game is over. */
  protected report(): ModeReport {
    return {};
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(Math.max(deltaMs / 1000, 0), MAX_FRAME_SECONDS);
    this.modeTime += dt;
    this.refresh();
    this.updateMode(dt);
    this.onReport(this.report());
  }

  /** A floor position (metres) as a screen position (pixels). */
  protected toScreen(point: FloorPoint): ScreenPoint {
    return floorToScreen(point, this.fit);
  }

  /** A length on the floor (metres) in screen pixels. */
  protected metresToPixels(metres: number): number {
    return metres * this.fit.scale;
  }

  /** Floor (metres) → camera image (fractions), for laying camera pictures over the floor. */
  protected floorToImage(): Matrix3 | null {
    return this.floor.toImage;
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
    this.fit = this.stage.layout.floor;
  }
}
