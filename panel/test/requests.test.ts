import { describe, expect, it } from "vitest";
import { createMessage } from "@blsc/contract";
import { isDone, nothingToDo, timeoutMessage } from "../src/requests.ts";
import { NOTHING_CONNECTED, type Overview } from "../src/status.ts";

const view: Overview = {
  others: [],
  game: {
    connected: true,
    status: createMessage("status", {
      t: 1,
      component: "game",
      ok: true,
      mode: "dots",
      explain_view: false,
      shell_state: "playing",
    }),
  },
  vision: {
    connected: true,
    status: createMessage("status", {
      t: 1,
      component: "vision",
      ok: true,
      detector: "background",
    }),
  },
};

describe("requests", () => {
  it("are done only when the exhibit's own status says so", () => {
    expect(isDone({ kind: "mode", id: "dots" }, view)).toBe(true);
    expect(isDone({ kind: "mode", id: "constellation" }, view)).toBe(false);
    expect(isDone({ kind: "detector", id: "background" }, view)).toBe(true);
    expect(isDone({ kind: "detector", id: "dark_blobs" }, view)).toBe(false);
    expect(isDone({ kind: "explain", on: false }, view)).toBe(true);
    expect(isDone({ kind: "explain", on: true }, view)).toBe(false);
  });

  it("ending a game and going to the lobby follow the shell", () => {
    expect(isDone({ kind: "end" }, view)).toBe(false);
    expect(isDone({ kind: "lobby" }, view)).toBe(false);
    const status = { ...view.game.status!, shell_state: "lobby" as const };
    const inLobby = { ...view, game: { connected: true, status } };
    expect(isDone({ kind: "end" }, inLobby)).toBe(true);
    expect(isDone({ kind: "lobby" }, inLobby)).toBe(true);
  });

  it("send a choice of the last game again when no game is on", () => {
    const inState = (shell_state: "lobby" | "wrap_up" | "intro" | "camera_lost") => ({
      ...view,
      game: { connected: true, status: { ...view.game.status!, shell_state } },
    });
    const last = { kind: "mode", id: "dots" } as const;
    for (const state of ["lobby", "wrap_up"] as const) {
      expect(nothingToDo(last, inState(state))).toBe(false);
      expect(isDone(last, inState(state))).toBe(false);
    }
    expect(nothingToDo(last, inState("intro"))).toBe(true);
    expect(nothingToDo(last, view)).toBe(true);
    // Camera lost: still sent, and done once the game reports holding it.
    expect(nothingToDo(last, inState("camera_lost"))).toBe(false);
    expect(isDone(last, inState("camera_lost"))).toBe(true);
  });

  it("are never done while nothing is known", () => {
    expect(isDone({ kind: "mode", id: "dots" }, NOTHING_CONNECTED)).toBe(false);
    expect(isDone({ kind: "explain", on: false }, NOTHING_CONNECTED)).toBe(false);
  });

  it("say which component didn't answer", () => {
    expect(timeoutMessage({ kind: "detector", id: "x" })).toContain("Vision");
    expect(timeoutMessage({ kind: "mode", id: "x" })).toContain("game");
  });
});
