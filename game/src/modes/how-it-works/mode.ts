/**
 * How it works: a short guided tour of the exhibit, from the camera to the
 * computer to the projector (SPEC.md SH-17). Visitors pick it in the lobby
 * like a game. The slides move on by themselves, each after the same time, so
 * there's always time to read. The words are in `slides.ts`.
 */
import type { FloorPoint, FloorSize, ModeInfo, ModeLogic } from "../api.ts";
import { PARTS, SLIDES, type Part, type Slide } from "./slides.ts";

export const info: ModeInfo = {
  id: "how-it-works",
  name: "How it works",
  category: "cooperative",
  description: "A guided tour: how the camera, computer and projector make the games.",
  instruction: "See how the computer finds you",
  guide: true,
};

/** Long enough to read two lines and try something. */
export const SLIDE_SECONDS = 12;
/** Standing this close to a corner lights it up. */
export const CORNER_RADIUS_METRES = 0.45;

export class HowItWorksLogic implements ModeLogic {
  /** Seconds since the start. */
  elapsed = 0;
  people: readonly FloorPoint[] = [];
  /** Whether someone is on each corner: top left, top right, bottom right, bottom left. */
  cornersLit: readonly boolean[] = [false, false, false, false];

  update(people: readonly FloorPoint[], dt: number, floor: FloorSize): void {
    this.elapsed += dt;
    this.people = people;
    this.cornersLit = floorCorners(floor).map((corner) =>
      people.some((p) => Math.hypot(p.x - corner.x, p.y - corner.y) <= CORNER_RADIUS_METRES),
    );
  }

  /** Which slide is showing, counting from 0. The last one stays until the end. */
  get index(): number {
    return Math.min(Math.floor(this.elapsed / SLIDE_SECONDS), SLIDES.length - 1);
  }

  get slide(): Slide {
    return SLIDES[this.index]!;
  }

  /** Seconds since this slide appeared. */
  get slideTime(): number {
    return this.elapsed - this.index * SLIDE_SECONDS;
  }

  get finished(): boolean {
    return this.elapsed >= SLIDES.length * SLIDE_SECONDS;
  }

  /** How full each slide's mark is, 0 to 1, for each part. */
  progress(): { part: Part; slides: number[] }[] {
    return PARTS.map((part) => ({
      part,
      slides: SLIDES.flatMap((slide, i) =>
        slide.part === part ? [clamp(this.elapsed / SLIDE_SECONDS - i)] : [],
      ),
    }));
  }
}

/** Clockwise from the top left, like the tape corners. */
export function floorCorners({ width, height }: FloorSize): FloorPoint[] {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

/** How far through a step that starts at `from` seconds and takes `seconds`, 0 to 1. */
export function step(time: number, from: number, seconds: number): number {
  return clamp((time - from) / seconds);
}

function clamp(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}
