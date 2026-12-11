import { describe, expect, it } from "vitest";
import { DotsLogic, info } from "../../src/modes/dots/mode.ts";
import { crowd, ModeHarness, walk } from "../harness.ts";

describe("Dots mode", () => {
  it("is the cooperative mode called dots", () => {
    expect(info).toMatchObject({ id: "dots", category: "cooperative" });
  });

  it("shows nothing on an empty floor", () => {
    const harness = new ModeHarness(new DotsLogic()).run(1, []);
    expect(harness.logic.dots).toEqual([]);
  });

  it("puts a dot on each of 12 people (SPEC.md G-6)", () => {
    const harness = new ModeHarness(new DotsLogic());
    const people = crowd(12, harness.floor);
    harness.run(2, people);
    expect(harness.logic.dots).toEqual(people);
  });

  it("follows someone walking across", () => {
    const harness = new ModeHarness(new DotsLogic());
    const across = walk({ x: 0, y: 1.5 }, { x: 4, y: 1.5 }, 2);
    harness.run(1, (t) => [across(t)]);
    expect(harness.logic.dots[0]!.x).toBeCloseTo(2, 1);
    harness.run(1, (t) => [across(1 + t)]);
    expect(harness.logic.dots[0]!.x).toBeCloseTo(4, 1);
  });

  it("keeps up as people come and go mid-round", () => {
    const harness = new ModeHarness(new DotsLogic());
    harness.run(3, (t) => crowd(t < 1 ? 3 : t < 2 ? 15 : 0, harness.floor));
    expect(harness.logic.dots).toEqual([]);
    expect(harness.logic.mostPeople).toBe(15);
  });
});
