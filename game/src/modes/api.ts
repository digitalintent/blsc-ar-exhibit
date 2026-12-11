/**
 * The mode API: what a game mode is and what it gets to work with
 * (SPEC.md G-2, G-3).
 *
 * HOW TO WRITE A MODE
 *
 * A mode is one folder, `game/src/modes/<id>/`, with two files. The game
 * finds it by itself: adding a mode changes no other file. See `dots/` for
 * a small, complete example.
 *
 * 1. `mode.ts`: the rules, with no Phaser in sight, so they can be tested.
 *    It exports:
 *      - `info`: a `ModeInfo` (id, name, category, short description).
 *        The id must match the folder name.
 *      - a logic class implementing `ModeLogic`. Each frame its `update` gets
 *        the people on the floor (metres), the seconds since the last frame,
 *        and the floor size. Keep all game state (score, targets, timers)
 *        here.
 *
 * 2. `scene.ts`: how it looks. Its default export is a class extending
 *    `ModeScene` (see `ModeScene.ts`). In `create()`, make the logic and
 *    the drawing objects. In `updateMode(dt)`, call the logic's `update`
 *    with `this.people` and draw what it says, using `this.toScreen()` and
 *    `this.metresToPixels()` to turn metres into pixels.
 *
 * Test the logic with the harness in `game/test/harness.ts`, which steps it
 * with simulated people, including crowds and people coming and going.
 *
 * RULES OF THE FLOOR
 *
 * - Positions are in metres. (0, 0) is the top left tape corner, x goes
 *   right and y goes down, up to the floor's width and height.
 * - There is no "who": the list of people is just positions, in no
 *   particular order, and can change length at any moment. People merge,
 *   split, appear and vanish (SPEC.md G-3). Design around groups and areas
 *   ("is someone on this star?"), never around a particular player.
 * - Zero people is normal. So are 10 or more (SPEC.md G-6).
 * - The floor size can change while the mode runs (staff settings).
 * - Reset (from the operator panel) restarts the scene, which calls
 *   `create()` again, so build all state there.
 */
import type { FloorPoint, FloorSize } from "../calibration.ts";

export type { FloorPoint, FloorSize };

export const MODE_CATEGORIES = ["cooperative", "competitive", "game", "puzzle"] as const;

/** The kind of mode, shown on the operator panel (SPEC.md G-2). */
export type ModeCategory = (typeof MODE_CATEGORIES)[number];

/** Describes a mode to the game and the operator panel. */
export interface ModeInfo {
  /** Short machine name, the same as the folder name, e.g. "constellation". */
  id: string;
  /** Name shown to staff, e.g. "Constellation". */
  name: string;
  category: ModeCategory;
  /** One short sentence saying what players do. */
  description: string;
}

/** A mode's rules, separate from drawing so they can be tested headless. */
export interface ModeLogic {
  /**
   * Advance the mode by one frame.
   *
   * @param people Everyone on the floor now, in metres. No order, no ids.
   * @param dt Seconds since the last frame (about 1/60).
   * @param floor The floor size in metres.
   */
  update(people: readonly FloorPoint[], dt: number, floor: FloorSize): void;
}
