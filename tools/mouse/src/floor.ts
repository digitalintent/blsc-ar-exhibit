/**
 * The people on the pretend camera image, and what pointers (mouse, pen,
 * fingers) do to them. Plain functions with no DOM, so they can be tested
 * without a browser. `main.ts` turns browser events into these calls.
 *
 * Positions are normalized camera image coordinates (0 to 1, origin top
 * left), the same as vision reports (SPEC.md C-3).
 */
import { createMessage, type Detections } from "@blsc/contract";

/** The camera image we pretend to be: a typical 1280×720 webcam frame. */
export const FRAME: [number, number] = [1280, 720];

/** How close, in frame pixels, a click must be to a person to pick them up. */
export const HIT_RADIUS = 30;

/** The detector name the game sees for this source. */
export const DETECTOR = "mouse";

export interface Point {
  x: number;
  y: number;
}

export interface Person extends Point {
  id: number;
  /** True for a finger on a touchscreen: the person disappears when the finger lifts. */
  whileTouching: boolean;
}

export interface Floor {
  people: Person[];
  /** Which person each pointer currently holds, by pointer id. */
  held: Map<number, number>;
  nextId: number;
}

/** What `main.ts` tells us about a pointer when it goes down. */
export interface PointerDown {
  pointerId: number;
  pointerType: string; // "mouse", "pen" or "touch"
  button: number; // 0 = main button, 2 = right button
  ctrlKey: boolean;
}

export function createFloor(): Floor {
  return { people: [], held: new Map(), nextId: 1 };
}

/**
 * Right-click removes a person. Ctrl-click counts as a right-click too,
 * because that's how a Mac with a one-button mouse or trackpad right-clicks.
 */
export function isRemoveClick(pointer: PointerDown): boolean {
  return pointer.pointerType !== "touch" && (pointer.button === 2 || pointer.ctrlKey);
}

/**
 * The person nearest to `point` within HIT_RADIUS, ignoring anyone already
 * held by another pointer. Distance is measured in frame pixels, because
 * normalized x and y are stretched differently on a 16:9 image.
 */
export function personAt(floor: Floor, point: Point): Person | undefined {
  const heldIds = new Set(floor.held.values());
  let nearest: Person | undefined;
  let nearestDistance = HIT_RADIUS;
  for (const person of floor.people) {
    if (heldIds.has(person.id)) continue;
    const dx = (person.x - point.x) * FRAME[0];
    const dy = (person.y - point.y) * FRAME[1];
    const distance = Math.hypot(dx, dy);
    if (distance <= nearestDistance) {
      nearest = person;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/**
 * A pointer went down at `point`. Right-click removes the person there.
 * Otherwise the pointer picks up the person there, or places a new one.
 * A mouse or pen places a person who stays; a finger places a person who
 * only lasts while the finger is down.
 */
export function pointerDown(floor: Floor, pointer: PointerDown, point: Point): void {
  const hit = personAt(floor, point);

  if (isRemoveClick(pointer)) {
    if (hit) floor.people = floor.people.filter((person) => person.id !== hit.id);
    return;
  }

  if (hit) {
    floor.held.set(pointer.pointerId, hit.id);
    return;
  }

  const person: Person = {
    id: floor.nextId++,
    ...clampPoint(point),
    whileTouching: pointer.pointerType === "touch",
  };
  floor.people.push(person);
  floor.held.set(pointer.pointerId, person.id);
}

/** A pointer moved. If it is holding someone, they move with it. */
export function pointerMove(floor: Floor, pointerId: number, point: Point): void {
  const id = floor.held.get(pointerId);
  const person = floor.people.find((p) => p.id === id);
  if (!person) return;
  const clamped = clampPoint(point);
  person.x = clamped.x;
  person.y = clamped.y;
}

/** A pointer was released (or cancelled). Finger people leave with the finger. */
export function pointerUp(floor: Floor, pointerId: number): void {
  const id = floor.held.get(pointerId);
  floor.held.delete(pointerId);
  floor.people = floor.people.filter((person) => !(person.id === id && person.whileTouching));
}

/** Remove everyone, including people held by fingers that are still down. */
export function clearFloor(floor: Floor): void {
  floor.people = [];
  floor.held.clear();
}

/**
 * The detections message for the people on the floor right now, exactly as
 * vision would send it. `t` is the time in seconds since the epoch.
 */
export function detectionsMessage(floor: Floor, t: number): Detections {
  return createMessage("detections", {
    t,
    detector: DETECTOR,
    frame: [...FRAME],
    detections: floor.people.map((person) => ({
      kind: "person",
      x: person.x,
      y: person.y,
      confidence: null, // rule-based, like the background detector
    })),
  });
}

/**
 * Converts a pointer position in page pixels to normalized image
 * coordinates, given where the image is drawn on the page.
 * Pointers dragged off the image are kept at its edge.
 */
export function toNormalized(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): Point {
  return clampPoint({
    x: (clientX - rect.left) / rect.width,
    y: (clientY - rect.top) / rect.height,
  });
}

function clampPoint(point: Point): Point {
  return { x: clamp01(point.x), y: clamp01(point.y) };
}

function clamp01(value: number): number {
  // Also guards against NaN, e.g. from a zero-sized image before layout.
  if (!(value > 0)) return 0;
  return Math.min(value, 1);
}
