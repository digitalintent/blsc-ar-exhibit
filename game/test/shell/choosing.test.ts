import { describe, expect, it } from "vitest";
import { createMessage } from "@blsc/contract";
import { Floor } from "../../src/floor.ts";
import { Dwell, type Circle } from "../../src/shell/dwell.ts";
import { GAME_RADIUS_METRES, Lobby, lobbyPlaces } from "../../src/shell/lobby.ts";
import { RedRing } from "../../src/shell/ring.ts";
import { DWELL_SECONDS, RING_LOST_SECONDS } from "../../src/shell/timings.ts";
import { Tutorial, tutorialCircles } from "../../src/shell/tutorial.ts";
import type { FloorPoint, FloorSize } from "../../src/modes/api.ts";

const DT = 1 / 60;
const SMALL: FloorSize = { width: 2.2, height: 1.8 };
const FLOORS: FloorSize[] = [SMALL, { width: 4, height: 3 }, { width: 5, height: 4 }];
const frames = (seconds: number, step: (t: number) => void) => {
  for (let i = 0; i < Math.round(seconds / DT); i += 1) step(i * DT);
};
const gap = (a: Circle, b: Circle) => Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;

describe("Dwell (SH-4)", () => {
  it("fills in its time", () => {
    const dwell = new Dwell();
    frames(DWELL_SECONDS - 0.1, () => expect(dwell.update(true, DT)).toBe(false));
    frames(0.15, () => dwell.update(true, DT));
    expect(dwell.progress).toBe(1);
  });

  it("drains when someone is missed, instead of starting again", () => {
    const dwell = new Dwell();
    frames(1, () => dwell.update(true, DT));
    frames(0.2, () => dwell.update(false, DT));
    expect(dwell.progress).toBeCloseTo(0.8 / DWELL_SECONDS);
    frames(5, () => dwell.update(false, DT));
    expect(dwell.progress).toBe(0);
  });
});

describe("RedRing (SH-5)", () => {
  const spot = { x: 1, y: 1, radius: 0.2 };

  it("waits for someone at its spot, then follows them past other people", () => {
    const ring = new RedRing();
    ring.update([{ x: 1.5, y: 1 }], spot, DT);
    expect(ring.position).toBeNull();
    const other = { x: 2, y: 1.4 };
    frames(2, (t) => ring.update([other, { x: 1 + t, y: 1 }], spot, DT));
    expect(ring.position!.x).toBeCloseTo(3, 1);
    expect(ring.position!.y).toBe(1);
  });

  it("waits a moment for a missed wearer, then goes back", () => {
    const ring = new RedRing();
    ring.update([{ x: 1, y: 1 }], spot, DT);
    const farAway = [{ x: 3, y: 1 }];
    frames(RING_LOST_SECONDS - 0.1, () => ring.update(farAway, spot, DT));
    expect(ring.position).toEqual({ x: 1, y: 1 });
    expect(ring.hasWearer).toBe(false);
    frames(0.2, () => ring.update(farAway, spot, DT));
    expect(ring.position).toBeNull();
  });
});

describe("Tutorial (SH-3)", () => {
  it.each(["practice", "skip"] as const)("ends when anyone fills the %s circle", (which) => {
    const tutorial = new Tutorial();
    const people = [{ x: 1, y: 1 }, tutorialCircles(SMALL)[which]];
    let done = false;
    frames(DWELL_SECONDS + 0.1, () => (done = tutorial.update(people, SMALL, DT) || done));
    expect(done).toBe(true);
  });

  it.each(FLOORS)("has room to stand between the circles on $width × $height m", (floor) => {
    const { practice, skip } = tutorialCircles(floor);
    expect(gap(practice, skip)).toBeGreaterThan(0.4);
  });
});

describe("Lobby (SH-6)", () => {
  const ids = ["constellation", "states-of-matter"];
  const run = (lobby: Lobby, seconds: number, people: FloorPoint[], can = () => true) => {
    let chosen: string | null = null;
    frames(seconds, () => (chosen ??= lobby.update(people, ids, can, SMALL, DT)));
    return chosen;
  };
  const { games, spot } = lobbyPlaces(2, SMALL);

  it("only lets the ring's wearer choose", () => {
    const lobby = new Lobby();
    expect(run(lobby, 5, [games[0]!])).toBeNull();
    expect(lobby.progress("constellation")).toBe(0);

    // Someone takes the ring and walks to the second game.
    run(lobby, 0.1, [games[0]!, spot]);
    const steps = 10;
    for (let i = 1; i <= steps; i += 1) {
      const at = {
        x: spot.x + ((games[1]!.x - spot.x) * i) / steps,
        y: spot.y + ((games[1]!.y - spot.y) * i) / steps,
      };
      run(lobby, 0.05, [games[0]!, at]);
    }
    expect(run(lobby, DWELL_SECONDS + 0.1, [games[0]!, games[1]!])).toBe("states-of-matter");
  });

  it("doesn't fill a game that needs more people", () => {
    const lobby = new Lobby();
    lobby.ring.position = games[1]!;
    expect(run(lobby, 5, [games[1]!], () => false)).toBeNull();
    expect(lobby.progress("states-of-matter")).toBe(0);
  });

  it("shows up to five choices on the small floor, and as many as fit of many", () => {
    expect(games).toHaveLength(2);
    expect(games[0]!.radius).toBe(GAME_RADIUS_METRES);
    expect(lobbyPlaces(3, SMALL).games).toHaveLength(3);
    expect(lobbyPlaces(4, SMALL).games).toHaveLength(4);
    expect(lobbyPlaces(20, SMALL).games).toHaveLength(5);
    expect(lobbyPlaces(20, { width: 5, height: 4 }).games.length).toBeGreaterThan(4);
    expect(lobbyPlaces(0, SMALL).games).toEqual([]);
  });

  it("keeps every circle on the floor and apart, whatever the number of games", () => {
    for (const floor of FLOORS) {
      for (let count = 1; count <= 12; count += 1) {
        const places = lobbyPlaces(count, floor);
        const circles = [...places.games, places.spot];
        circles.forEach((circle, i) => {
          expect(circle.x - circle.radius).toBeGreaterThan(0);
          expect(circle.x + circle.radius).toBeLessThan(floor.width);
          expect(circle.y - circle.radius).toBeGreaterThan(0);
          for (const other of circles.slice(i + 1)) expect(gap(circle, other)).toBeGreaterThan(0.2);
        });
      }
    }
    expect(GAME_RADIUS_METRES).toBeGreaterThan(0.3);
  });
});

describe("Floor.peopleInsideTape", () => {
  it("leaves out someone watching from just outside", () => {
    const floor = new Floor(SMALL);
    // The tape is in the middle of the picture, so there's room to stand outside it.
    floor.setCorners([
      [0.2, 0.2],
      [0.8, 0.2],
      [0.8, 0.8],
      [0.2, 0.8],
    ]);
    const person = (x: number) => ({ kind: "person" as const, x, y: 0.5, confidence: null });
    const detections = [person(0.5), person(0.83)];
    const message = { t: 0, detector: "test", frame: [640, 480] as [number, number], detections };
    floor.update(createMessage("detections", message), 0);
    expect(floor.people(0)).toHaveLength(2);
    expect(floor.peopleInsideTape(0)).toEqual([{ x: expect.closeTo(1.1), y: expect.closeTo(0.9) }]);
  });
});
