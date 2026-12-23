import { describe, expect, it } from "vitest";
import type { Status } from "@blsc/contract";
import { controlStates, detectorChoices, modeChoices } from "../src/controls.ts";
import { NOTHING_CONNECTED, type Overview } from "../src/status.ts";

const both: Overview = {
  vision: { connected: true },
  game: { connected: true },
  others: [],
};

describe("controlStates", () => {
  it("disables everything without the server", () => {
    const controls = controlStates(false, both);
    expect(controls.game.enabled).toBe(false);
    expect(controls.vision.enabled).toBe(false);
    expect(controls.acceptCorners.enabled).toBe(false);
    expect(controls.game.reason).toMatch(/server/);
  });

  it("disables game and vision controls when they aren't connected, with a reason", () => {
    const controls = controlStates(true, NOTHING_CONNECTED);
    expect(controls.game).toEqual({
      enabled: false,
      reason: "Game not connected. Is the game page open?",
    });
    expect(controls.vision).toEqual({
      enabled: false,
      reason: "Vision not connected. Is vision running?",
    });
    // Accepted corners are stored by the server, so the game needn't be there.
    expect(controls.acceptCorners.enabled).toBe(true);
  });

  it("enables everything when all are connected", () => {
    const controls = controlStates(true, both);
    expect(controls.game).toEqual({ enabled: true, reason: "" });
    expect(controls.vision).toEqual({ enabled: true, reason: "" });
  });
});

describe("choices", () => {
  it("builds the mode picker from the game's modes", () => {
    const game: Status = {
      v: 0,
      type: "status",
      t: 0,
      component: "game",
      ok: true,
      mode: "dots",
      shell_state: "playing",
      modes: [
        { id: "dots", name: "Dots", category: "game" },
        { id: "chase", name: "Chase", category: "competitive", description: "Catch the light" },
      ],
    };
    expect(modeChoices(game)).toEqual([
      { id: "dots", label: "Dots", detail: "game", current: true },
      { id: "chase", label: "Chase", detail: "competitive: Catch the light", current: false },
    ]);
  });

  it("marks a game as now only while it's introduced or played", () => {
    const last = (shell_state: Status["shell_state"]) =>
      modeChoices({
        v: 0,
        type: "status",
        t: 0,
        component: "game",
        ok: true,
        mode: "chase",
        modes: [{ id: "chase", name: "Chase", category: "game" }],
        shell_state,
      })[0]!.current;
    expect(last("intro")).toBe(true);
    expect(last("playing")).toBe(true);
    for (const state of ["attract", "tutorial", "lobby", "wrap_up", "camera_lost"] as const) {
      expect(last(state), state).toBe(false);
    }
  });

  it("builds the detector picker from vision's detectors", () => {
    const vision: Status = {
      v: 0,
      type: "status",
      t: 0,
      component: "vision",
      ok: true,
      detector: "background",
      detectors: ["background", "dark_blobs"],
    };
    expect(detectorChoices(vision).map((c) => [c.id, c.current])).toEqual([
      ["background", true],
      ["dark_blobs", false],
    ]);
  });

  it("has no choices without a status", () => {
    expect(modeChoices(undefined)).toEqual([]);
    expect(detectorChoices(undefined)).toEqual([]);
  });
});
