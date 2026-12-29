import { expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@blsc/contract";
import { gainFor } from "../src/sounds/player.ts";

it("is at full volume by default, silent when muted, and quieter in between", () => {
  expect(gainFor(DEFAULT_SETTINGS)).toBe(1);
  expect(gainFor({ sound: false, volume: 100 })).toBe(0);
  expect(gainFor({ sound: true, volume: 0 })).toBe(0);
  expect(gainFor({ sound: true, volume: 50 })).toBeCloseTo(0.25);
});
