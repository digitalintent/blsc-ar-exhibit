import { describe, expect, it } from "vitest";
import { Floor } from "../../src/floor.ts";
import {
  floorCorners,
  HowItWorksLogic,
  info,
  SLIDE_SECONDS,
  step,
} from "../../src/modes/how-it-works/mode.ts";
import { layOverFloor, type Pixels } from "../../src/modes/how-it-works/silhouettes.ts";
import { SLIDES } from "../../src/modes/how-it-works/slides.ts";

const FLOOR = { width: 2.2, height: 1.8 };

describe("how it works", () => {
  it("is a guide that anyone can pick, even alone", () => {
    expect(info).toMatchObject({ guide: true, id: "how-it-works" });
    expect(info.inLobby ?? true).toBe(true);
    expect(info.fewestPeople ?? 1).toBe(1);
  });

  it("shows every slide for the same time, whoever is there, then finishes", () => {
    const logic = new HowItWorksLogic();
    const seen: string[] = [];
    for (let t = 0; t < SLIDES.length * SLIDE_SECONDS - 0.5; t += 0.5) {
      logic.update(t % 3 === 0 ? [] : [{ x: 1, y: 1 }], 0.5, FLOOR);
      expect(logic.finished).toBe(t + 0.5 >= SLIDES.length * SLIDE_SECONDS);
      if (seen.at(-1) !== logic.slide.id) seen.push(logic.slide.id);
    }
    expect(seen).toEqual(SLIDES.map((slide) => slide.id));
    logic.update([], 0.5, FLOOR);
    expect(logic.finished).toBe(true);
    expect(logic.slide.id).toBe(SLIDES.at(-1)!.id);
  });

  it("goes camera, computer, projector, and marks how far along it is", () => {
    const logic = new HowItWorksLogic();
    logic.update([], 2.5 * SLIDE_SECONDS, FLOOR);
    const progress = logic.progress();
    expect(progress.map(({ part }) => part)).toEqual(["camera", "computer", "projector"]);
    expect(progress.map(({ slides }) => slides)).toEqual([
      [1, 1],
      [0.5, 0, 0, 0],
      [0, 0],
    ]);
  });

  it("lights only the corners people stand on", () => {
    const logic = new HowItWorksLogic();
    logic.update([{ x: 2.1, y: 0.1 }], 0.1, FLOOR);
    expect(logic.cornersLit).toEqual([false, true, false, false]);
    logic.update([{ x: 1.1, y: 0.9 }], 0.1, FLOOR);
    expect(logic.cornersLit).toEqual([false, false, false, false]);
    logic.update(floorCorners(FLOOR), 0.1, FLOOR);
    expect(logic.cornersLit).toEqual([true, true, true, true]);
  });

  it("keeps the words short enough to fit and read", () => {
    for (const { heading, words } of SLIDES) {
      expect(heading.length).toBeLessThanOrEqual(36);
      const lines = words.split("\n");
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(55);
    }
  });

  it("steps from 0 to 1", () => {
    expect([step(0, 1, 2), step(2, 1, 2), step(9, 1, 2)]).toEqual([0, 0.5, 1]);
  });
});

describe("layOverFloor", () => {
  const blank = (width: number, height: number): Pixels => ({
    data: new Uint8ClampedArray(width * height * 4),
    width,
    height,
  });
  const paint = (p: Pixels, x: number, y: number, [r, g, b]: [number, number, number]) =>
    p.data.set([r, g, b, 255], (y * p.width + x) * 4);
  /** A white square with a green ring's line across it, in the top left of the picture. */
  const picture = () => {
    const p = blank(40, 40);
    for (let y = 0; y < 40; y += 1) for (let x = 0; x < 40; x += 1) paint(p, x, y, [0, 0, 0]);
    for (let y = 2; y < 18; y += 1) for (let x = 2; x < 18; x += 1) paint(p, x, y, [250, 252, 250]);
    for (let x = 0; x < 40; x += 1) paint(p, x, 10, [0, 220, 0]);
    return p;
  };
  const solid = (p: Pixels, x: number, y: number) => p.data[(y * p.width + x) * 4 + 3] === 255;

  it("keeps the shapes, fills in the rings on them, and drops the rest", () => {
    const floor = new Floor(FLOOR);
    const out = blank(40, 40);
    expect(layOverFloor(picture(), out, FLOOR, floor.toImage!, "silhouette")).toBe(true);
    expect(solid(out, 10, 5)).toBe(true);
    expect(solid(out, 10, 10)).toBe(true); // under the ring's line
    expect(solid(out, 30, 10)).toBe(false); // the ring outside the shape
    expect(solid(out, 30, 30)).toBe(false);
  });

  it("turns with the floor, so shapes are where the games put people", () => {
    const floor = new Floor(FLOOR);
    floor.setRotation(180);
    const out = blank(40, 40);
    layOverFloor(picture(), out, FLOOR, floor.toImage!, "silhouette");
    expect(solid(out, 34, 34)).toBe(true);
    expect(solid(out, 5, 5)).toBe(false);
  });

  it("says when there's nothing to see, as with simulated people", () => {
    const out = blank(40, 40);
    const rings = blank(40, 40);
    for (let x = 5; x < 15; x += 1) paint(rings, x, 10, [0, 220, 0]);
    const { toImage } = new Floor(FLOOR);
    expect(layOverFloor(rings, out, FLOOR, toImage!, "silhouette")).toBe(false);
  });

  it("shows the camera picture itself only when asked to", () => {
    const out = blank(40, 40);
    const { toImage } = new Floor(FLOOR);
    layOverFloor(picture(), out, FLOOR, toImage!, "camera");
    expect([...out.data.slice((30 * 40 + 30) * 4, (30 * 40 + 30) * 4 + 4)]).toEqual([0, 0, 0, 255]);
  });
});
