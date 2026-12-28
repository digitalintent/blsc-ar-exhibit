import { describe, expect, it } from "vitest";
import { createMessage, type Status } from "@blsc/contract";
import type { Overview } from "../src/status.ts";
import { afterConnectionChange, nowShowing, shellActions } from "../src/today.ts";

const modes = [
  { id: "dots", name: "Dots", category: "cooperative" as const },
  { id: "constellation", name: "Constellation", category: "puzzle" as const },
];
const visitorsChoose = { locked_mode: null, floor_choices: true, sound: true, volume: 100 };

/** A connected game in this shell state, with Constellation as the last game. */
function showing(shell_state: Status["shell_state"], mode = "constellation"): Overview {
  const fields = { t: 1, component: "game" as const, ok: true, mode, modes, shell_state };
  return {
    others: [],
    vision: { connected: true },
    game: { connected: true, status: createMessage("status", fields) },
  };
}

describe("what is showing now", () => {
  it("says it in plain words, naming the game only where it's on the wall", () => {
    const headline = (state: Status["shell_state"]) =>
      nowShowing(true, showing(state), visitorsChoose).headline;
    expect(headline("attract")).toContain("opening screen");
    expect(headline("lobby")).toContain("choosing");
    expect(headline("lobby")).not.toContain("Constellation");
    expect(headline("intro")).toBe("Constellation is about to start.");
    expect(headline("playing")).toBe("Constellation is being played.");
    expect(headline("wrap_up")).toBe("The result of Constellation.");
    expect(headline("camera_lost")).toContain("can't see the floor");
  });

  it("says when the lobby chooses by itself", () => {
    const settings = { ...visitorsChoose, floor_choices: false };
    expect(nowShowing(true, showing("lobby"), settings).headline).toContain("by itself");
  });

  it("mentions a lock, and that Dots is the marker check", () => {
    const settings = { ...visitorsChoose, locked_mode: "constellation" };
    const now = nowShowing(true, showing("playing", "dots"), settings);
    expect(now.headline).toBe("Dots (the marker check) is being played.");
    expect(now.notes).toEqual(["Locked to Constellation: there's no lobby."]);
  });

  it("says when the sound is off, so nobody hunts for a fault", () => {
    const notes = (change: object) =>
      nowShowing(true, showing("lobby"), { ...visitorsChoose, ...change }).notes;
    expect(notes({})).toEqual([]);
    expect(notes({ sound: false })).toEqual(["The sound is off."]);
    expect(notes({ volume: 0 })).toEqual(["The sound is off."]);
  });

  it("doesn't guess without the server or the game", () => {
    expect(nowShowing(false, showing("playing"), undefined).headline).toContain("Not known");
    const noGame: Overview = { ...showing("playing"), game: { connected: false } };
    expect(nowShowing(true, noGame, undefined).headline).toContain("game isn't running");
  });
});

describe("restart, end and lobby", () => {
  const actions = (state: Status["shell_state"], locked: string | null = null) => {
    const { restart, end, lobby } = shellActions(true, showing(state), locked);
    return { restart, end, lobby };
  };

  it("are offered only when the game would act on them", () => {
    expect(actions("playing")).toEqual({ restart: true, end: true, lobby: true });
    expect(actions("intro")).toEqual({ restart: true, end: false, lobby: true });
    expect(actions("lobby")).toEqual({ restart: false, end: false, lobby: false });
    for (const state of ["attract", "tutorial", "wrap_up"] as const) {
      expect(actions(state)).toEqual({ restart: false, end: false, lobby: true });
    }
    expect(actions("camera_lost")).toEqual({ restart: false, end: false, lobby: false });
  });

  it("has no lobby while locked, and says so", () => {
    expect(actions("playing", "constellation").lobby).toBe(false);
    expect(shellActions(true, showing("playing"), "constellation").hint).toContain("no lobby");
    expect(shellActions(true, showing("lobby"), null).hint).toContain("while a game is on");
    expect(shellActions(true, showing("playing"), null).hint).toBe("");
  });

  it("offers nothing without the game", () => {
    expect(shellActions(false, showing("playing"), null)).toMatchObject({ restart: false });
  });
});

describe("closing the arcade", () => {
  it("is closed when the connection drops after asking", () => {
    expect(afterConnectionChange("asked", false)).toBe("closed");
    expect(afterConnectionChange("closed", false)).toBe("closed");
  });

  it("is an ordinary lost connection if nobody asked", () => {
    expect(afterConnectionChange("no", false)).toBe("no");
  });

  it("is over when the exhibit is back", () => {
    expect(afterConnectionChange("closed", true)).toBe("no");
  });
});
