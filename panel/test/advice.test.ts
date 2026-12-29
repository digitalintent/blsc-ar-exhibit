import { describe, expect, it } from "vitest";
import { createMessage, type Status } from "@blsc/contract";
import { advice } from "../src/advice.ts";
import type { Overview } from "../src/status.ts";

function exhibit(vision: Partial<Status> = {}, game: Partial<Status> = {}): Overview {
  return {
    others: [],
    vision: {
      connected: true,
      status: createMessage("status", {
        t: 1,
        component: "vision",
        ok: true,
        camera_connected: true,
        camera_controls_locked: true,
        detection_rate: 30,
        ...vision,
      }),
    },
    game: {
      connected: true,
      status: createMessage("status", {
        t: 1,
        component: "game",
        ok: true,
        shell_state: "attract",
        ...game,
      }),
    },
  };
}

const problemsIn = (view: Overview, server = true) => advice(server, view).map((a) => a.problem);

describe("advice", () => {
  it("has none when all is well, or with simulated people", () => {
    expect(problemsIn(exhibit())).toEqual([]);
    const simulated = exhibit({ camera_connected: false });
    expect(problemsIn(simulated)).toEqual([]);
  });

  it("says only that the exhibit can't be reached without the server", () => {
    expect(problemsIn(exhibit({}, { ok: false }), false)).toEqual([
      "This page can't reach the exhibit.",
    ]);
  });

  it("covers a missing game and missing vision", () => {
    const nothing: Overview = {
      others: [],
      game: { connected: false },
      vision: { connected: false },
    };
    const found = problemsIn(nothing);
    expect(found).toHaveLength(2);
    expect(found[0]).toContain("game");
    expect(found[1]).toContain("Vision");
  });

  it("tells a camera fault from other vision trouble, once", () => {
    const unplugged = exhibit(
      { ok: false, camera_connected: false, detection_rate: 0 },
      { shell_state: "camera_lost" },
    );
    expect(problemsIn(unplugged)).toEqual(["The camera isn't giving a picture."]);
    expect(problemsIn(exhibit({ ok: false }))[0]).toContain("trouble finding people");
    expect(problemsIn(exhibit({ detection_rate: 0 }))[0]).toContain("sending nothing");
  });

  it("notices a game that stopped hearing vision, and unlocked camera controls", () => {
    expect(problemsIn(exhibit({}, { shell_state: "camera_lost" }))[0]).toContain("stopped hearing");
    expect(problemsIn(exhibit({ camera_controls_locked: false }))[0]).toContain("brightness");
    expect(problemsIn(exhibit({}, { ok: false }))[0]).toContain("game reports a problem");
  });

  it("asks for patience, not a restart, while the camera starts", () => {
    const starting = exhibit(
      { camera_starting: true, camera_controls_locked: false, detection_rate: 0 },
      { shell_state: "camera_lost" },
    );
    const found = advice(true, starting);
    expect(found).toHaveLength(1);
    expect(found[0]!.problem).toContain("starting");
    expect(found[0]!.action).not.toContain("close the arcade");
  });

  it("always says what to do", () => {
    const broken = exhibit({ ok: false, camera_connected: false }, { ok: false });
    for (const { action } of advice(true, broken)) expect(action).not.toBe("");
  });
});
