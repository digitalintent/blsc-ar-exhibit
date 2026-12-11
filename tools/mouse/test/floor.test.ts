import { describe, expect, it } from "vitest";
import { validateMessage } from "@blsc/contract";
import {
  clearFloor,
  createFloor,
  detectionsMessage,
  isRemoveClick,
  personAt,
  pointerDown,
  pointerMove,
  pointerUp,
  toNormalized,
  type PointerDown,
} from "../src/floor.ts";

const mouse = (overrides: Partial<PointerDown> = {}): PointerDown => ({
  pointerId: 1,
  pointerType: "mouse",
  button: 0,
  ctrlKey: false,
  ...overrides,
});

const finger = (pointerId: number): PointerDown => ({
  pointerId,
  pointerType: "touch",
  button: 0,
  ctrlKey: false,
});

/** Click: press and release in the same place. */
function click(floor: ReturnType<typeof createFloor>, x: number, y: number, pointer = mouse()) {
  pointerDown(floor, pointer, { x, y });
  pointerUp(floor, pointer.pointerId);
}

const positions = (floor: ReturnType<typeof createFloor>) =>
  floor.people.map((person) => [person.x, person.y]);

describe("toNormalized", () => {
  const rect = { left: 100, top: 50, width: 640, height: 360 };

  it("maps the image's corners and centre to 0–1", () => {
    expect(toNormalized(100, 50, rect)).toEqual({ x: 0, y: 0 });
    expect(toNormalized(740, 410, rect)).toEqual({ x: 1, y: 1 });
    expect(toNormalized(420, 230, rect)).toEqual({ x: 0.5, y: 0.5 });
  });

  it("keeps pointers outside the image at its edge", () => {
    expect(toNormalized(0, 1000, rect)).toEqual({ x: 0, y: 1 });
  });

  it("never returns NaN or Infinity, even for an image with no size yet", () => {
    expect(toNormalized(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 1,
      y: 1,
    });
    expect(toNormalized(0, 0, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe("placing, moving and removing with a mouse", () => {
  it("places a person who stays after the click", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    expect(positions(floor)).toEqual([[0.25, 0.5]]);
  });

  it("places a second person on a second click elsewhere", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    click(floor, 0.75, 0.5);
    expect(floor.people).toHaveLength(2);
  });

  it("drags a person by pressing on them and moving", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    pointerDown(floor, mouse(), { x: 0.26, y: 0.51 }); // close enough to pick them up
    pointerMove(floor, 1, { x: 0.6, y: 0.4 });
    pointerUp(floor, 1);
    expect(positions(floor)).toEqual([[0.6, 0.4]]);
  });

  it("keeps a dragged person inside the image", () => {
    const floor = createFloor();
    pointerDown(floor, mouse(), { x: 0.5, y: 0.5 });
    pointerMove(floor, 1, { x: 1.5, y: -0.2 });
    expect(positions(floor)).toEqual([[1, 0]]);
  });

  it("ignores moves from a pointer that isn't holding anyone", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    pointerMove(floor, 1, { x: 0.9, y: 0.9 });
    expect(positions(floor)).toEqual([[0.25, 0.5]]);
  });

  it("removes a person with a right-click", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    click(floor, 0.75, 0.5);
    click(floor, 0.25, 0.5, mouse({ button: 2 }));
    expect(positions(floor)).toEqual([[0.75, 0.5]]);
  });

  it("does nothing on a right-click on empty floor", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    click(floor, 0.75, 0.5, mouse({ button: 2 }));
    expect(positions(floor)).toEqual([[0.25, 0.5]]);
  });

  it("clears everyone", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    pointerDown(floor, finger(7), { x: 0.75, y: 0.5 });
    clearFloor(floor);
    expect(floor.people).toEqual([]);
    pointerMove(floor, 7, { x: 0.1, y: 0.1 }); // the finger is still down: no one comes back
    pointerUp(floor, 7);
    expect(floor.people).toEqual([]);
  });
});

describe("isRemoveClick", () => {
  it("is true for the right button or Ctrl-click (a Mac right-click)", () => {
    expect(isRemoveClick(mouse({ button: 2 }))).toBe(true);
    expect(isRemoveClick(mouse({ ctrlKey: true }))).toBe(true);
    expect(isRemoveClick(mouse())).toBe(false);
  });

  it("is never true for a finger", () => {
    expect(isRemoveClick({ ...finger(1), ctrlKey: true })).toBe(false);
  });
});

describe("multi-touch", () => {
  it("makes each finger a person while it touches", () => {
    const floor = createFloor();
    pointerDown(floor, finger(10), { x: 0.2, y: 0.2 });
    pointerDown(floor, finger(11), { x: 0.8, y: 0.8 });
    expect(floor.people).toHaveLength(2);

    pointerMove(floor, 11, { x: 0.7, y: 0.7 });
    expect(positions(floor)).toEqual([
      [0.2, 0.2],
      [0.7, 0.7],
    ]);

    pointerUp(floor, 10);
    expect(positions(floor)).toEqual([[0.7, 0.7]]);
    pointerUp(floor, 11);
    expect(floor.people).toEqual([]);
  });

  it("lets a finger drag a placed person, who stays when it lifts", () => {
    const floor = createFloor();
    click(floor, 0.5, 0.5);
    pointerDown(floor, finger(10), { x: 0.5, y: 0.5 });
    pointerMove(floor, 10, { x: 0.3, y: 0.3 });
    pointerUp(floor, 10);
    expect(positions(floor)).toEqual([[0.3, 0.3]]);
  });

  it("gives a second finger on the same spot its own person", () => {
    const floor = createFloor();
    pointerDown(floor, finger(10), { x: 0.5, y: 0.5 });
    pointerDown(floor, finger(11), { x: 0.5, y: 0.5 });
    expect(floor.people).toHaveLength(2);
  });
});

describe("personAt", () => {
  it("measures distance in frame pixels, so the hit area is round", () => {
    const floor = createFloor();
    click(floor, 0.5, 0.5);
    // 25 frame pixels away in x and in y: both inside the 30 pixel radius.
    expect(personAt(floor, { x: 0.5 + 25 / 1280, y: 0.5 })).toBeDefined();
    expect(personAt(floor, { x: 0.5, y: 0.5 + 25 / 720 })).toBeDefined();
    // 35 frame pixels away: outside.
    expect(personAt(floor, { x: 0.5, y: 0.5 + 35 / 720 })).toBeUndefined();
  });

  it("picks the nearest person when two overlap", () => {
    const floor = createFloor();
    click(floor, 0.5, 0.5);
    click(floor, 0.53, 0.5); // 38.4 frame pixels to the right: too far to pick up the first
    expect(floor.people).toHaveLength(2);
    // 25.6 pixels from the first and 12.8 from the second: within reach of both.
    expect(personAt(floor, { x: 0.52, y: 0.5 })?.id).toBe(floor.people[1]!.id);
  });
});

describe("detectionsMessage", () => {
  it("is a valid detections message, like vision sends", () => {
    const floor = createFloor();
    click(floor, 0.25, 0.5);
    const message = detectionsMessage(floor, 1733870000.5);
    expect(message).toEqual({
      v: 0,
      type: "detections",
      t: 1733870000.5,
      detector: "mouse",
      frame: [1280, 720],
      detections: [{ kind: "person", x: 0.25, y: 0.5, confidence: null }],
    });
    expect(validateMessage(message).ok).toBe(true);
  });

  it("has an empty list when nobody is placed", () => {
    const message = detectionsMessage(createFloor(), 0);
    expect(message.detections).toEqual([]);
    expect(validateMessage(message).ok).toBe(true);
  });
});
