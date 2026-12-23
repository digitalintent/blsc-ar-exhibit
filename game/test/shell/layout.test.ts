import { describe, expect, it } from "vitest";
import { panelLayout, Stage, stripsLayout } from "../../src/shell/layout.ts";

const SCREEN = { width: 1280, height: 720 };
const SMALL = { width: 2.2, height: 1.8 };
const FLOORS = [SMALL, { width: 4, height: 3 }, { width: 6, height: 2 }, { width: 2, height: 4 }];

describe("shell layout", () => {
  it("matches the screen images for the small floor", () => {
    const strips = stripsLayout(SMALL, SCREEN);
    expect(strips.left).toBeCloseTo(200);
    expect(strips.floor.scale).toBeCloseTo(400);
    const panel = panelLayout(SMALL, SCREEN);
    expect(panel.left).toBeCloseTo(397, 0);
    expect(panel.floor.scale).toBeCloseTo(346, -1);
  });

  it.each(FLOORS)("keeps a $width × $height m floor clear of the yellow", (floor) => {
    for (const layout of [panelLayout(floor, SCREEN), stripsLayout(floor, SCREEN)]) {
      const right = layout.floor.left + floor.width * layout.floor.scale;
      const bottom = layout.floor.top + floor.height * layout.floor.scale;
      expect(layout.floor.left).toBeGreaterThanOrEqual(layout.left);
      expect(right).toBeLessThanOrEqual(SCREEN.width - layout.right + 1e-6);
      expect(layout.floor.top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(SCREEN.height + 1e-6);
    }
    // Each strip is at least 12.5% of the width (SH-7).
    expect(stripsLayout(floor, SCREEN).left).toBeGreaterThanOrEqual(160 - 1e-6);
  });

  it("eases from one to the other without jumping", () => {
    const stage = new Stage();
    stage.update(false, SMALL, SCREEN, 1 / 60);
    let before = stage.layout.floor.left;
    for (let i = 0; i < 60; i += 1) {
      stage.update(true, SMALL, SCREEN, 1 / 60);
      expect(Math.abs(stage.layout.floor.left - before)).toBeLessThan(15);
      before = stage.layout.floor.left;
    }
    expect(stage.layout).toEqual(stripsLayout(SMALL, SCREEN));
  });
});
