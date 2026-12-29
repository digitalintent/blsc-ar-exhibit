/**
 * The mode API: what a game mode is and what it gets to work with
 * (SPEC.md G-2, G-3).
 *
 * HOW TO WRITE A MODE
 *
 * A mode is one folder, `game/src/modes/<id>/`, with two to four files. The game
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
 * 3. `picture.ts` (optional): a small moving picture of the game, for the
 *    lobby and the intro. See `ModePicture` below.
 *
 * 4. `sounds.ts` (optional): when to play which sound, from what the logic
 *    says. See `constellation/sounds.ts`. The sounds are in `src/sounds/`.
 *
 * Words, scores and timers don't go on the floor. The scene's `report()`
 * tells the shell what to show, and the shell draws it in the strips beside
 * the floor. That's also how a game says it has finished.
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
import type * as Phaser from "phaser";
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
  /** What to do, in a few words, shown in the intro, e.g. "Stand on every star together". */
  instruction?: string;
  /** The fewest people it can be played with. Default 1. */
  fewestPeople?: number;
  /** Whether visitors can pick it in the lobby. Default true. Staff can always start it. */
  inLobby?: boolean;
  /**
   * True for an explanation instead of a game, such as how it works. It comes
   * after the games in the lobby, fills the whole screen with no strips, gets
   * the camera pictures (`this.explain`), and goes back to the lobby with no
   * wrap-up or score.
   */
  guide?: boolean;
}

/** What a mode tells the shell each frame while it's being played (SPEC.md SH-7, M-1). */
export interface ModeReport {
  /**
   * What to aim for: a big word or two, with an optional smaller line above
   * and a small moving picture below, for those who can't read yet.
   */
  goal?: { small?: string; big: string; picture?: GoalPicture };
  /** The time limit, in seconds. */
  time?: { left: number; total: number };
  score?: { label: string; value: number };
  /** A win is being shown, so there's nothing to hurry for even if the time is running out. */
  celebrating?: boolean;
  /** The round being played, counting from 1. */
  round?: { number: number; of: number };
  /** How each finished round went, in order, for the wrap-up. */
  rounds?: readonly RoundResult[];
  /** Something for the host to say, up to about eight words. */
  hostLine?: string;
  /** How it's going, as the wrap-up heading if the game ended now. It never scolds. */
  result?: string;
  /** True once the game is over. */
  finished?: boolean;
}

export interface RoundResult {
  /** What the round was, in a word, e.g. "Solid". */
  label: string;
  /** Whether the group made it. */
  made: boolean;
}

/** Draws the goal in this colour, centred on x and y and within a square of this size. */
export type GoalPicture = (
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  time: number,
  colour: number,
) => void;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A small moving picture of a game's world, for the lobby and the intro. */
export interface ModePicture {
  /** The colour of the game's world, behind the picture. */
  background: number;
  /** For the instruction, on that background. */
  accent: number;
  /**
   * Draw inside this circle, in pixels. The background is already there.
   * `time` is in seconds, for slow movement.
   */
  draw(g: Phaser.GameObjects.Graphics, x: number, y: number, radius: number, time: number): void;
  /**
   * The score as a row of pictures for the wrap-up, for those who can't read
   * numbers yet, inside this box in pixels. The background is already there.
   * Not needed for a game that reports `rounds`: the shell draws those.
   */
  drawScore?(g: Phaser.GameObjects.Graphics, box: Box, score: number): void;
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
