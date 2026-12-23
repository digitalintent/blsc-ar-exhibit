import { describe, expect, it } from "vitest";
import {
  Challenge,
  HOLD_SECONDS,
  PAUSE_SECONDS,
  POINTS_FOR_MAKING_IT,
  POINTS_FOR_SPEED,
  ROUND_SECONDS,
  ROUNDS,
  type Substance,
  WAIT_FOR_FRIEND_SECONDS,
} from "../../src/modes/states-of-matter/challenge.ts";
import {
  type MatterState,
  StatesOfMatterLogic,
  reachableStates,
} from "../../src/modes/states-of-matter/mode.ts";
import { type FloorPoint, type FloorSize, ModeHarness } from "../harness.ts";

const STEP = 0.05;
const ALL: MatterState[] = ["solid", "liquid", "gas"];

/** A small seeded random number generator (mulberry32), so runs repeat exactly. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function group(state: MatterState, timeInState = 0): Substance {
  return { state, timeInState, presence: "group", reachable: ALL };
}

function run(challenge: Challenge, seconds: number, substance: Substance): void {
  for (let i = 0; i < Math.round(seconds / STEP); i += 1) challenge.update(substance, STEP);
}

/** A challenge just into its first round, with the group in this state. */
function started(state: MatterState, seed = 1): Challenge {
  const challenge = new Challenge(seeded(seed));
  run(challenge, PAUSE_SECONDS + STEP, group(state));
  expect(challenge.phase).toBe("round");
  return challenge;
}

describe("the States of matter challenge (SPEC.md M-3)", () => {
  it("never asks for the state the group is already in", () => {
    for (const state of ALL) {
      for (let seed = 0; seed < 20; seed += 1) {
        expect(started(state, seed).target).not.toBe(state);
      }
    }
  });

  it("gives more points the sooner the group holds the state", () => {
    const quick = started("gas");
    quick.update(group(quick.target!, HOLD_SECONDS), STEP);
    const slow = started("gas");
    run(slow, ROUND_SECONDS - 1, group("gas"));
    slow.update(group(slow.target!, HOLD_SECONDS), STEP);
    expect(quick.points).toBe(POINTS_FOR_MAKING_IT + POINTS_FOR_SPEED);
    expect(slow.points).toBeGreaterThanOrEqual(POINTS_FOR_MAKING_IT);
    expect(slow.points).toBeLessThan(quick.points);
  });

  it("doesn't count passing through", () => {
    const challenge = started("gas");
    run(challenge, 1, group(challenge.target!, HOLD_SECONDS - 0.1));
    expect(challenge.points).toBe(0);
  });

  it("finishes after its rounds, even if nobody ever makes it", () => {
    const challenge = new Challenge(seeded(1));
    run(challenge, ROUNDS * (PAUSE_SECONDS + ROUND_SECONDS) + 2, group("gas"));
    expect(challenge).toMatchObject({ phase: "finished", points: 0, round: ROUNDS });
  });

  it("stops the clock for someone on their own, and gives up after a while", () => {
    const challenge = started("gas");
    const { secondsLeft } = challenge;
    const alone: Substance = { ...group("gas"), presence: "alone" };
    run(challenge, WAIT_FOR_FRIEND_SECONDS - 1, alone);
    expect(challenge).toMatchObject({ phase: "round", secondsLeft });
    run(challenge, 2, alone);
    expect(challenge.phase).toBe("finished");
  });

  it("leaves an empty floor to the shell, which gives people time to step on", () => {
    const challenge = started("gas");
    run(challenge, 2 * WAIT_FOR_FRIEND_SECONDS, { ...group("gas"), presence: "empty" });
    expect(challenge.phase).toBe("round");
  });

  it("remembers how each round went, for the wrap-up", () => {
    const challenge = started("gas");
    const first = challenge.target!;
    challenge.update(group(first, HOLD_SECONDS), STEP);
    run(challenge, PAUSE_SECONDS + ROUND_SECONDS + 0.2, group(first));
    expect(challenge.results).toHaveLength(2);
    expect(challenge.results[0]).toEqual({ target: first, made: true });
    expect(challenge.results[1]!.made).toBe(false);
  });

  it("asks for something else if there's no longer room to be a gas", () => {
    const challenge = new Challenge(() => 0.99); // the last choice: a gas
    run(challenge, PAUSE_SECONDS + STEP, group("solid"));
    expect(challenge.target).toBe("gas");
    challenge.update({ ...group("solid"), reachable: ["solid", "liquid"] }, STEP);
    expect(challenge.target).toBe("liquid");
  });
});

/**
 * People who follow the instructions, roughly: they walk at a child's pace,
 * keep a shoulder's width apart, and nobody stands in a perfect grid.
 */
class Players {
  readonly at: FloorPoint[];
  private readonly floor: FloorSize;
  private readonly random: () => number;

  constructor(count: number, floor: FloorSize, random: () => number) {
    this.floor = floor;
    this.random = random;
    this.at = Array.from({ length: count }, () => ({
      x: random() * floor.width,
      y: random() * floor.height,
    }));
  }

  /** Move towards the state, by stepping towards or away from the nearest others. */
  step(target: MatterState | null, wantedGap: number, dt: number): void {
    if (!target) return;
    const middle = {
      x: this.at.reduce((sum, p) => sum + p.x, 0) / this.at.length,
      y: this.at.reduce((sum, p) => sum + p.y, 0) / this.at.length,
    };
    for (const person of this.at) {
      let [vx, vy] = [0, 0];
      let nearest = Infinity;
      for (const other of this.at) {
        if (other === person) continue;
        const [dx, dy] = [person.x - other.x, person.y - other.y];
        const gap = Math.max(Math.hypot(dx, dy), 0.01);
        nearest = Math.min(nearest, gap);
        if (gap < wantedGap) {
          const push = (3 * (wantedGap - gap)) / wantedGap;
          vx += (dx / gap) * push;
          vy += (dy / gap) * push;
        }
      }
      if (nearest > wantedGap) {
        vx += (middle.x - person.x) * 2;
        vy += (middle.y - person.y) * 2;
      }
      vx += (this.random() - 0.5) * 0.6;
      vy += (this.random() - 0.5) * 0.6;
      const speed = Math.max(Math.hypot(vx, vy) / 0.7, 1);
      person.x = Math.min(Math.max(person.x + (vx / speed) * dt, 0), this.floor.width);
      person.y = Math.min(Math.max(person.y + (vy / speed) * dt, 0), this.floor.height);
    }
  }
}

describe("every target can be reached (SPEC.md M-3)", () => {
  const small = { width: 2.2, height: 1.8 };
  const big = { width: 4, height: 3 };

  /** The share of rounds that players who follow the instructions win. */
  function winRate(count: number, floor: FloorSize) {
    const won: Record<MatterState, number> = { solid: 0, liquid: 0, gas: 0 };
    const asked: Record<MatterState, number> = { solid: 0, liquid: 0, gas: 0 };
    for (let seed = 0; seed < 6; seed += 1) {
      const random = seeded(seed);
      const logic = new StatesOfMatterLogic({ random, particleCount: 0 });
      const harness = new ModeHarness(logic, { floor, fps: 20 });
      const players = new Players(count, floor, random);
      const finished = () => logic.challenge.phase === "finished";
      let { target } = logic.challenge;
      for (let i = 0; i < 20 * 100 && !finished(); i += 1) {
        const { round } = logic.challenge;
        if (logic.challenge.phase === "round") ({ target } = logic.challenge);
        const { solidLine, gasLine } = logic;
        const gap = { solid: 0.38, liquid: (solidLine + gasLine) / 2, gas: gasLine * 1.5 };
        players.step(target, target ? gap[target] : 1, 1 / 20);
        harness.step(players.at);
        const over = logic.challenge.round !== round || finished();
        if (over && target) {
          asked[target] += 1;
          if (logic.challenge.lastPoints! > 0) won[target] += 1;
        }
      }
    }
    return { won, asked };
  }

  it.each([
    ...[2, 3, 4, 5, 6, 8, 10].map((count) => [count, small] as const),
    ...[2, 5, 10, 20].map((count) => [count, big] as const),
  ])("by %i people on $width × $height m", (count, floor) => {
    const { won, asked } = winRate(count, floor);
    for (const state of reachableStates(count, floor)) {
      expect(asked[state], state).toBeGreaterThan(0);
      expect(won[state] / asked[state], `${state} ${won[state]}/${asked[state]}`).toBeGreaterThan(
        0.8,
      );
    }
  });

  it("offers a gas to 8 people on the smallest floor, but not to a packed one", () => {
    expect(reachableStates(8, small)).toContain("gas");
    expect(reachableStates(20, small)).not.toContain("gas");
  });
});
