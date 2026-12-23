import { describe, expect, it } from "vitest";
import {
  floorUnit,
  panelLayout,
  screenUnit,
  Stage,
  stripsLayout,
  stripUnit,
} from "../../src/shell/layout.ts";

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

  it("makes room on the right for the how-it-works picture", () => {
    for (const floor of FLOORS) {
      const { left, right, floor: fit } = stripsLayout(floor, SCREEN, 400);
      expect(right).toBeGreaterThanOrEqual(400 - 1e-6);
      expect(left).toBeGreaterThanOrEqual(160 - 1e-6);
      expect(left + floor.width * fit.scale + right).toBeCloseTo(SCREEN.width);
    }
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

describe("sizes of words and logos", () => {
  const unitsOn = (screen: typeof SCREEN, floor = { width: 4, height: 3 }) => {
    const panel = panelLayout(floor, screen);
    const { scale } = panel.floor;
    const size = { width: floor.width * scale, height: floor.height * scale };
    return {
      ...{ panel, size },
      screen: screenUnit(screen),
      floor: floorUnit(size, screen),
      strip: stripUnit(stripsLayout(floor, screen).left, screen),
    };
  };

  it("are the screen's height on a 16:9 screen, where they were designed", () => {
    const units = unitsOn(SCREEN, SMALL);
    expect(units.screen).toBe(720);
    expect(units.floor).toBeCloseTo(720, -1);
    expect(units.strip).toBe(720);
  });

  it.each([
    { width: 1920, height: 1080 },
    { width: 1024, height: 768 },
    { width: 960, height: 720 },
    { width: 760, height: 720 },
    { width: 1000, height: 460 },
    { width: 600, height: 900 },
  ])("never outgrow what they're in at $width × $height", (screen) => {
    for (const floor of FLOORS) {
      const units = unitsOn(screen, floor);
      // The shares the 16:9 design has, give or take a little.
      expect(units.screen / units.panel.left).toBeLessThan(1.83);
      expect(units.floor / units.size.width).toBeLessThan(0.96);
      expect(units.floor / units.size.height).toBeLessThan(1.24);
      expect(units.strip / stripsLayout(floor, screen).left).toBeLessThan(3.9);
      expect(Math.max(units.screen, units.floor, units.strip)).toBeLessThanOrEqual(screen.height);
    }
  });
});
