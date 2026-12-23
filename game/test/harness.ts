/**
 * Test harness for mode logic (SPEC.md D-2, G-6): runs a mode's rules with
 * simulated people, no Phaser, no browser, no camera.
 *
 *   const harness = new ModeHarness(new DotsLogic());
 *   harness.run(2, crowd(12, harness.floor));           // 12 people stand still for 2 s
 *   harness.run(1, (t) => [walk({ x: 0, y: 1 }, { x: 4, y: 1 }, 1)(t)]); // one walks across
 *   expect(harness.logic.dots).toHaveLength(1);
 *
 * People are floor positions in metres, the same as modes get in the game.
 * Give a fixed list, or a function of time (seconds since the start of
 * that `run`) returning the list for each frame. Lists can change length
 * from one frame to the next: people appearing and disappearing.
 */
import type { Circle, FloorPoint, FloorSize, ModeLogic } from "../src/modes/api.ts";

export type { FloorPoint, FloorSize };

/** Who is on the floor: a fixed list, or a list for each moment. */
export type People = readonly FloorPoint[] | ((time: number) => readonly FloorPoint[]);

export interface HarnessOptions {
  /** Floor size in metres. Default 4 × 3, the default setting. */
  floor?: FloorSize;
  /** Frames per second. Default 60, as in the game. */
  fps?: number;
}

export class ModeHarness<L extends ModeLogic> {
  readonly logic: L;
  floor: FloorSize;
  readonly fps: number;
  /** The finish spot's area, if the test wants one. */
  finishSpot: Circle | null = null;
  /** Seconds simulated so far. */
  time = 0;
  /** Frames simulated so far. */
  frames = 0;

  constructor(logic: L, options: HarnessOptions = {}) {
    this.logic = logic;
    this.floor = options.floor ?? { width: 4, height: 3 };
    this.fps = options.fps ?? 60;
  }

  /** Run one frame with these people. */
  step(people: readonly FloorPoint[], dt = 1 / this.fps): this {
    this.logic.update(people, dt, this.floor, this.finishSpot);
    this.time += dt;
    this.frames += 1;
    return this;
  }

  /** Run frames for `seconds`, asking `people` who's there each frame. */
  run(seconds: number, people: People): this {
    const frames = Math.round(seconds * this.fps);
    for (let frame = 0; frame < frames; frame++) {
      const t = frame / this.fps;
      this.step(typeof people === "function" ? people(t) : people);
    }
    return this;
  }
}

/** `count` people spread evenly over the floor, in rows. */
export function crowd(count: number, floor: FloorSize = { width: 4, height: 3 }): FloorPoint[] {
  const columns = Math.max(1, Math.ceil(Math.sqrt((count * floor.width) / floor.height)));
  const rows = Math.max(1, Math.ceil(count / columns));
  return Array.from({ length: count }, (_, i) => ({
    x: ((i % columns) + 0.5) * (floor.width / columns),
    y: (Math.floor(i / columns) + 0.5) * (floor.height / rows),
  }));
}

/** `count` people close together around `centre`, within `radius` metres. */
export function cluster(count: number, centre: FloorPoint, radius = 0.5): FloorPoint[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / Math.max(count, 1)) * 2 * Math.PI;
    const distance = count === 1 ? 0 : radius;
    return { x: centre.x + Math.cos(angle) * distance, y: centre.y + Math.sin(angle) * distance };
  });
}

/** Someone walking in a straight line from `from` to `to` over `seconds`, then standing there. */
export function walk(
  from: FloorPoint,
  to: FloorPoint,
  seconds: number,
): (time: number) => FloorPoint {
  return (time) => {
    const progress = seconds > 0 ? Math.min(Math.max(time / seconds, 0), 1) : 1;
    return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress };
  };
}
