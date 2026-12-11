import { describe, expect, it } from "vitest";
import { fitFloor, floorToScreen } from "../src/screen.ts";

describe("fitFloor", () => {
  it("fills the height of a wide screen, centred, with bars at the sides", () => {
    const fit = fitFloor({ width: 4, height: 3 }, { width: 1920, height: 1080 });
    expect(fit.scale).toBe(360); // 1080 px / 3 m
    expect(fit.top).toBe(0);
    expect(fit.left).toBe((1920 - 4 * 360) / 2);
  });

  it("fills the width of a tall screen", () => {
    const fit = fitFloor({ width: 4, height: 3 }, { width: 800, height: 1000 });
    expect(fit.scale).toBe(200);
    expect(fit.left).toBe(0);
    expect(fit.top).toBe((1000 - 600) / 2);
  });

  it("gives a harmless zero fit for an empty screen or floor", () => {
    expect(fitFloor({ width: 4, height: 3 }, { width: 0, height: 0 }).scale).toBe(0);
    expect(fitFloor({ width: 0, height: 3 }, { width: 100, height: 100 }).scale).toBe(0);
  });
});

describe("floorToScreen", () => {
  it("turns metres into pixels", () => {
    const fit = fitFloor({ width: 4, height: 3 }, { width: 1920, height: 1080 });
    expect(floorToScreen({ x: 0, y: 0 }, fit)).toEqual({ x: 240, y: 0 });
    expect(floorToScreen({ x: 2, y: 1.5 }, fit)).toEqual({ x: 960, y: 540 });
    expect(floorToScreen({ x: 4, y: 3 }, fit)).toEqual({ x: 1680, y: 1080 });
  });
});
