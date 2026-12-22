import { describe, expect, it } from "vitest";
import { footprintsAt, STEP_SECONDS, TRAIL_SECONDS } from "../src/footprints.ts";

describe("attract footprints", () => {
  it("leaves trails of prints that stay on the screen", () => {
    for (let t = 0; t < 600; t += 7.3) {
      for (const print of footprintsAt(t)) {
        expect(print.x).toBeGreaterThan(0.02);
        expect(print.x).toBeLessThan(0.98);
        expect(print.y).toBeGreaterThan(0.02);
        expect(print.y).toBeLessThan(0.98);
        expect(Number.isFinite(print.angle)).toBe(true);
      }
    }
  });

  it("shows each walker's last few seconds of steps, fading with age", () => {
    const prints = footprintsAt(100);
    const perWalker = Math.ceil(TRAIL_SECONDS / STEP_SECONDS);
    expect(prints.length).toBeGreaterThanOrEqual(3 * (perWalker - 1));
    expect(prints.length).toBeLessThanOrEqual(3 * perWalker);
    for (const print of prints) {
      expect(print.strength).toBeGreaterThan(0);
      expect(print.strength).toBeLessThanOrEqual(1);
    }
  });

  it("starts with an empty screen and builds up", () => {
    expect(footprintsAt(0).length).toBeLessThanOrEqual(1);
    expect(footprintsAt(-5)).toHaveLength(footprintsAt(0).length);
    expect(footprintsAt(3).length).toBeGreaterThan(footprintsAt(1).length);
  });

  it("alternates left and right feet along each trail", () => {
    const prints = footprintsAt(50);
    // Prints come walker by walker, oldest first.
    let alternations = 0;
    for (let i = 1; i < prints.length; i++) {
      if (prints[i]!.left !== prints[i - 1]!.left) alternations += 1;
    }
    expect(alternations).toBeGreaterThanOrEqual(prints.length - 3);
  });

  it("points prints the way the walker is going", () => {
    // Between two steps of one walker, the walker moves roughly the way the toe points.
    const prints = footprintsAt(80, 1).filter((_, i) => i < 4);
    const [a, , c] = prints;
    const heading = Math.atan2(c!.y - a!.y, c!.x - a!.x);
    const difference = Math.abs(
      Math.atan2(Math.sin(heading - a!.angle), Math.cos(heading - a!.angle)),
    );
    expect(difference).toBeLessThan(Math.PI / 3);
  });

  it("is the same picture at the same time", () => {
    expect(footprintsAt(42.5)).toEqual(footprintsAt(42.5));
  });
});
