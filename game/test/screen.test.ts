import { expect, it } from "vitest";
import { floorToScreen } from "../src/screen.ts";

it("floorToScreen turns metres into pixels", () => {
  const fit = { scale: 360, left: 240, top: 0 };
  expect(floorToScreen({ x: 0, y: 0 }, fit)).toEqual({ x: 240, y: 0 });
  expect(floorToScreen({ x: 2, y: 1.5 }, fit)).toEqual({ x: 960, y: 540 });
  expect(floorToScreen({ x: 4, y: 3 }, fit)).toEqual({ x: 1680, y: 1080 });
});
