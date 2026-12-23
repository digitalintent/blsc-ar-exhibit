import { afterEach, describe, expect, it, vi } from "vitest";
import { type Store, TodaysBest } from "../../src/shell/best.ts";
import { TEAM_NAMES } from "../../src/shell/teamNames.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

function memory(start: string | null = null): Store & { value: string | null } {
  return {
    value: start,
    getItem() {
      return this.value;
    },
    setItem(_key, value) {
      this.value = value;
    },
  };
}

const DAY = () => "2026-12-29";

describe("today's best (SPEC.md SH-9)", () => {
  it("shows the best three for the game, earliest first when equal", () => {
    const best = new TodaysBest(null, DAY);
    const teams = [4, 9, 6, 9].map((score) => best.add("sky", score).team);
    best.add("matter", 340);
    const board = best.board("sky");
    expect(board.map((entry) => entry.score)).toEqual([9, 9, 6]);
    expect(board.map((entry) => entry.team)).toEqual([teams[1], teams[3], teams[2]]);
    expect(board.map((entry) => entry.place)).toEqual([1, 2, 3]);
  });

  it("adds a group's own row under the third, with its real place", () => {
    const best = new TodaysBest(null, DAY);
    for (const score of [9, 8, 7, 6]) best.add("sky", score);
    const mine = best.add("sky", 1);
    expect(best.board("sky", mine)).toHaveLength(4);
    expect(best.board("sky", mine).at(-1)).toMatchObject({ team: mine.team, place: 5 });
  });

  it("survives a reload, and stores nothing but the entry", () => {
    const store = memory();
    const { team } = new TodaysBest(store, DAY).add("sky", 6);
    expect(new TodaysBest(store, DAY).board("sky")[0]).toMatchObject({ team, score: 6 });
    expect(JSON.parse(store.value!)).toEqual([{ team, score: 6, mode: "sky", date: DAY() }]);
  });

  it("starts empty each day, even if the page stays open overnight", () => {
    let date = "2026-12-29";
    const store = memory();
    const best = new TodaysBest(store, () => date);
    best.add("sky", 6);
    date = "2026-12-30";
    expect(best.board("sky")).toEqual([]);
    best.add("sky", 2);
    expect(JSON.parse(store.value!)).toHaveLength(1);
  });

  it.each(["not json", "{}", '[null, 3, {"team": "Comet"}]'])(
    "starts empty if the storage holds nonsense: %s",
    (nonsense) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(new TodaysBest(memory(nonsense), DAY).board("sky")).toEqual([]);
    },
  );

  it("works without storage that can be read or written", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fail = () => {
      throw new Error("blocked");
    };
    const best = new TodaysBest({ getItem: fail, setItem: fail }, DAY);
    best.add("sky", 6);
    expect(best.board("sky")).toHaveLength(1);
  });

  it("never gives two groups the same name in a day", () => {
    const best = new TodaysBest(null, DAY);
    const count = TEAM_NAMES.length * 2 + 5;
    const names = Array.from({ length: count }, () => best.add("sky", 1).team);
    expect(new Set(names).size).toBe(count);
  });

  it("has names short enough to fit, with no repeats", () => {
    expect(new Set(TEAM_NAMES).size).toBe(TEAM_NAMES.length);
    for (const name of TEAM_NAMES) expect(name).toMatch(/^[A-Z][a-z]{2,9}$/);
  });
});
