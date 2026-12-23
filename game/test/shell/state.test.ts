import { afterEach, describe, expect, it, vi } from "vitest";
import { Shell, type ShellMode, type ShellState } from "../../src/shell/state.ts";
import {
  CAMERA_BACK_WITHIN_SECONDS,
  FIRST_DETECTIONS_WITHIN_SECONDS,
  GAME_EMPTY_SECONDS,
  INTRO_SECONDS,
  LEAVING_SECONDS,
  LOBBY_SECONDS,
  LOBBY_WITHOUT_CHOICES_SECONDS,
  MENU_EMPTY_SECONDS,
  STAFF_STEP_ON_SECONDS,
  STEP_ON_SECONDS,
  TUTORIAL_SECONDS,
  TUTORIAL_WITHOUT_CHOICES_SECONDS,
  WRAP_UP_SECONDS,
} from "../../src/shell/timings.ts";

const MODES: ShellMode[] = [
  { id: "constellation", fewestPeople: 1, inLobby: true },
  { id: "dots", fewestPeople: 1, inLobby: false },
  { id: "states-of-matter", fewestPeople: 2, inLobby: true },
];
/** Enough to be safely past a time limit, whatever the rounding. */
const A_MOMENT = 0.1;

/** Steps a Shell through fake time at 60 frames a second. */
class Exhibit {
  readonly changes: string[] = [];
  readonly shell: Shell;

  constructor(modes: ShellMode[] = MODES) {
    this.shell = new Shell(modes, (from, to) => this.changes.push(`${from} → ${to}`));
  }

  run(seconds: number, people: number, visionLive = true): this {
    const frames = Math.round(seconds * 60);
    for (let i = 0; i < frames; i += 1) this.shell.update(people, visionLive, 1 / 60);
    return this;
  }

  loseCamera(seconds: number): this {
    return this.run(seconds, 0, false);
  }
}

/** An exhibit taken to a state the way visitors would get there. */
function exhibitIn(state: ShellState, people = 2): Exhibit {
  const exhibit = new Exhibit();
  const { shell } = exhibit;
  exhibit.run(1, 0);
  const steps: [ShellState, () => void][] = [
    ["attract", () => {}],
    ["tutorial", () => exhibit.run(STEP_ON_SECONDS + A_MOMENT, people)],
    ["lobby", () => shell.finishTutorial()],
    ["intro", () => shell.chooseGame("constellation")],
    ["playing", () => exhibit.run(INTRO_SECONDS + A_MOMENT, people)],
    ["wrap_up", () => shell.endGame()],
  ];
  for (const [reached, step] of steps) {
    step();
    expect(shell.state).toBe(reached);
    if (reached === state) break;
  }
  if (state === "camera_lost") exhibit.loseCamera(A_MOMENT);
  exhibit.changes.length = 0;
  return exhibit;
}

const AFTER_ATTRACT: ShellState[] = ["tutorial", "lobby", "intro", "playing", "wrap_up"];

afterEach(() => vi.restoreAllMocks());

describe("a normal visit (SH-2)", () => {
  it("goes from attract through a game and back to the lobby", () => {
    const exhibit = exhibitIn("attract");
    exhibit.run(1, 2);
    exhibit.shell.finishTutorial();
    exhibit.shell.chooseGame("states-of-matter");
    expect(exhibit.shell.mode).toBe("states-of-matter");
    exhibit.run(INTRO_SECONDS + A_MOMENT, 2);
    exhibit.shell.endGame();
    exhibit.run(WRAP_UP_SECONDS + A_MOMENT, 2);
    expect(exhibit.changes).toEqual([
      "attract → tutorial",
      "tutorial → lobby",
      "lobby → intro",
      "intro → playing",
      "playing → wrap_up",
      "wrap_up → lobby",
    ]);
  });

  it("stays in attract while a detection flickers", () => {
    const exhibit = exhibitIn("attract");
    for (let i = 0; i < 100; i += 1) exhibit.run(0.2, 1).run(0.05, 0);
    expect(exhibit.shell.state).toBe("attract");
  });

  it("moves on from the tutorial by itself", () => {
    const exhibit = exhibitIn("tutorial");
    exhibit.run(TUTORIAL_SECONDS - 1, 2);
    expect(exhibit.shell.state).toBe("tutorial");
    exhibit.run(1, 2);
    expect(exhibit.shell.state).toBe("lobby");
  });

  it("skips the tutorial when staff turned it off, even halfway through", () => {
    const off = exhibitIn("attract");
    off.shell.setTutorial(false);
    expect(off.run(1, 1).shell.state).toBe("lobby");

    const halfway = exhibitIn("tutorial");
    halfway.shell.setTutorial(false);
    expect(halfway.shell.state).toBe("lobby");
  });

  it("ignores events that don't belong to the current state", () => {
    const lobby = exhibitIn("lobby");
    lobby.shell.finishTutorial();
    lobby.shell.endGame();
    lobby.shell.restartGame();
    expect(lobby.changes).toEqual([]);

    const playing = exhibitIn("playing");
    playing.shell.chooseGame("states-of-matter");
    expect(playing.changes).toEqual([]);
  });
});

describe("an empty floor (SH-2)", () => {
  it.each(["tutorial", "lobby"] as ShellState[])("soon leads from %s to attract", (state) => {
    const exhibit = exhibitIn(state);
    exhibit.run(MENU_EMPTY_SECONDS - A_MOMENT, 0);
    expect(exhibit.shell.state).toBe(state);
    exhibit.run(2 * A_MOMENT, 0);
    expect(exhibit.shell.state).toBe("attract");
  });

  it("starts counting again when someone comes back", () => {
    const exhibit = exhibitIn("lobby");
    for (let i = 0; i < 5; i += 1) exhibit.run(MENU_EMPTY_SECONDS - 1, 0).run(A_MOMENT, 1);
    expect(exhibit.shell.state).toBe("lobby");
  });

  it("shows the wrap-up to its end, then goes to attract", () => {
    const exhibit = exhibitIn("wrap_up");
    exhibit.run(WRAP_UP_SECONDS - 1, 0);
    expect(exhibit.shell.state).toBe("wrap_up");
    exhibit.run(1 + A_MOMENT, 0);
    expect(exhibit.changes).toEqual(["wrap_up → attract"]);
  });
});

describe("everyone leaving a game (SH-8)", () => {
  it("counts down, then ends the game with its result, then goes to attract", () => {
    const exhibit = exhibitIn("playing");
    exhibit.run(GAME_EMPTY_SECONDS - A_MOMENT, 0);
    expect(exhibit.shell.leavingIn).toBeNull();
    exhibit.run(2 * A_MOMENT, 0);
    expect(exhibit.shell.leavingIn).toBeCloseTo(LEAVING_SECONDS - A_MOMENT);
    exhibit.run(LEAVING_SECONDS - 2 * A_MOMENT, 0);
    expect(exhibit.shell.state).toBe("playing");
    exhibit.run(2 * A_MOMENT, 0);
    expect(exhibit.shell.state).toBe("wrap_up");
    exhibit.run(WRAP_UP_SECONDS + A_MOMENT, 0);
    expect(exhibit.changes).toEqual(["playing → wrap_up", "wrap_up → attract"]);
  });

  it("carries on when someone steps back on, with a full countdown next time", () => {
    const exhibit = exhibitIn("playing");
    exhibit.run(GAME_EMPTY_SECONDS + LEAVING_SECONDS - 1, 0).run(A_MOMENT, 1);
    expect(exhibit.shell).toMatchObject({ state: "playing", leavingIn: null });
    exhibit.run(GAME_EMPTY_SECONDS + LEAVING_SECONDS - 1, 0);
    expect(exhibit.shell.state).toBe("playing");
  });

  it("opens the lobby after the wrap-up if a new group has stepped on", () => {
    const exhibit = exhibitIn("playing");
    exhibit.run(GAME_EMPTY_SECONDS + LEAVING_SECONDS + A_MOMENT, 0);
    exhibit.run(WRAP_UP_SECONDS + A_MOMENT, 2);
    expect(exhibit.changes).toEqual(["playing → wrap_up", "wrap_up → lobby"]);
  });

  it("forgets the countdown if the camera is lost during it", () => {
    const exhibit = exhibitIn("playing")
      .run(GAME_EMPTY_SECONDS + 2, 0)
      .loseCamera(2);
    exhibit.run(1 / 60, 1);
    expect(exhibit.shell).toMatchObject({ state: "playing", leavingIn: null });
  });
});

describe("choosing in the lobby (SH-6)", () => {
  it("refuses a game that needs more people, a hidden one and an unknown one", () => {
    const { shell, changes } = exhibitIn("lobby", 1);
    shell.chooseGame("states-of-matter");
    shell.chooseGame("dots");
    shell.chooseGame("nope");
    expect(changes).toEqual([]);
    expect(shell.canChoose("constellation")).toBe(true);
  });

  it("starts the next game in lobby order when nobody chooses, and goes round", () => {
    const exhibit = exhibitIn("lobby");
    const played: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      exhibit.run(LOBBY_SECONDS + A_MOMENT, 2);
      expect(exhibit.shell.state).toBe("intro");
      played.push(exhibit.shell.mode);
      exhibit.shell.goToLobby();
    }
    expect(played).toEqual(["constellation", "states-of-matter", "constellation"]);
  });

  it("passes over games that need more people", () => {
    const exhibit = exhibitIn("wrap_up", 1); // just played constellation
    exhibit.run(WRAP_UP_SECONDS + LOBBY_SECONDS + 2 * A_MOMENT, 1);
    expect(exhibit.shell.mode).toBe("constellation");
    expect(exhibit.shell.state).toBe("intro");
  });

  it("runs by itself with choosing on the floor turned off (SH-4)", () => {
    const exhibit = exhibitIn("attract");
    exhibit.shell.setFloorChoices(false);
    exhibit.run(1, 2).run(TUTORIAL_WITHOUT_CHOICES_SECONDS, 2);
    expect(exhibit.shell.state).toBe("lobby");
    expect(exhibit.shell.nextGame).toBe("constellation");
    exhibit.run(LOBBY_WITHOUT_CHOICES_SECONDS + A_MOMENT, 2);
    expect(exhibit.shell).toMatchObject({ state: "intro", mode: "constellation" });
  });

  it("keeps waiting if no game fits, and gives a newcomer time to choose", () => {
    const exhibit = new Exhibit([{ id: "pairs", fewestPeople: 2, inLobby: true }]);
    exhibit.shell.setTutorial(false);
    exhibit.run(1, 1).run(LOBBY_SECONDS, 1);
    expect(exhibit.shell.state).toBe("lobby");
    exhibit.run(LOBBY_SECONDS / 2, 2);
    expect(exhibit.shell.state).toBe("lobby");
  });
});

describe("staff controls (SH-10, P-9)", () => {
  it.each(["attract", ...AFTER_ATTRACT] as ShellState[])("start a mode from %s", (state) => {
    const { shell } = exhibitIn(state);
    shell.staffChooseMode("dots"); // staff can start hidden modes
    expect([shell.state, shell.mode]).toEqual(["intro", "dots"]);
  });

  it("give people time to step on after starting a mode on an empty floor", () => {
    const exhibit = exhibitIn("attract");
    exhibit.run(100, 0);
    exhibit.shell.staffChooseMode("dots");
    exhibit.run(STAFF_STEP_ON_SECONDS + GAME_EMPTY_SECONDS - 1, 0);
    expect(exhibit.shell).toMatchObject({ state: "playing", leavingIn: null });
    exhibit.run(1 + LEAVING_SECONDS + A_MOMENT, 0);
    expect(exhibit.shell.state).toBe("wrap_up");
  });

  it("ignore an unknown mode", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { shell, changes } = exhibitIn("playing");
    shell.staffChooseMode("nope");
    expect(changes).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("restart a game from its intro", () => {
    const { shell, changes } = exhibitIn("playing");
    shell.restartGame();
    expect(changes).toEqual(["playing → intro"]);
    expect(shell.mode).toBe("constellation");
  });

  it("locked: skips the lobby after the tutorial and after a game", () => {
    const exhibit = exhibitIn("tutorial");
    exhibit.shell.setLockedMode("states-of-matter");
    expect(exhibit.shell.state).toBe("tutorial"); // newcomers still get it
    exhibit.shell.finishTutorial();
    expect([exhibit.shell.state, exhibit.shell.mode]).toEqual(["intro", "states-of-matter"]);
    exhibit.run(INTRO_SECONDS + A_MOMENT, 2);
    exhibit.shell.endGame();
    exhibit.run(WRAP_UP_SECONDS + A_MOMENT, 2);
    expect(exhibit.shell.state).toBe("intro");
    exhibit.shell.goToLobby();
    expect(exhibit.shell.state).toBe("intro");
  });

  it("locking interrupts the lobby and other games, but not the same game", () => {
    for (const state of ["lobby", "intro", "playing"] as ShellState[]) {
      const { shell } = exhibitIn(state);
      shell.setLockedMode("states-of-matter");
      expect([shell.state, shell.mode]).toEqual(["intro", "states-of-matter"]);
    }
    const same = exhibitIn("playing");
    same.shell.setLockedMode("constellation");
    expect(same.changes).toEqual([]);
  });

  it("the same lock sent again changes nothing", () => {
    const { shell, changes } = exhibitIn("lobby");
    shell.setLockedMode("constellation");
    shell.staffChooseMode("dots"); // once, despite the lock
    changes.length = 0;
    shell.setLockedMode("constellation"); // staff saved some other setting
    expect(changes).toEqual([]);
    expect(shell.mode).toBe("dots");
  });

  it("unlocking lets the game finish, then opens the lobby", () => {
    const exhibit = exhibitIn("playing");
    exhibit.shell.setLockedMode("constellation");
    exhibit.shell.setLockedMode(null);
    expect(exhibit.shell.state).toBe("playing");
    exhibit.shell.endGame();
    exhibit.run(WRAP_UP_SECONDS + A_MOMENT, 2);
    expect(exhibit.shell.state).toBe("lobby");
  });

  it("a lock to a mode that no longer exists leaves the exhibit unlocked", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { shell } = exhibitIn("lobby");
    shell.setLockedMode("deleted-mode");
    expect(shell.lockedMode).toBeNull();
    expect(shell.state).toBe("lobby");
  });
});

describe("a lost camera (SH-11)", () => {
  it.each(AFTER_ATTRACT)("pauses %s and carries on where it was", (state) => {
    const exhibit = exhibitIn(state);
    exhibit.run(2, 2);
    const before = exhibit.shell.timeInState;
    exhibit.loseCamera(CAMERA_BACK_WITHIN_SECONDS - 1);
    expect(exhibit.shell.state).toBe("camera_lost");
    exhibit.run(1 / 60, 2);
    expect(exhibit.shell.state).toBe(state);
    expect(exhibit.shell.timeInState).toBeCloseTo(before);
  });

  it("carries on if people are missed in the first moment", () => {
    const exhibit = exhibitIn("playing").loseCamera(5);
    exhibit.run(0.3, 0).run(A_MOMENT, 2);
    expect(exhibit.shell.state).toBe("playing");
  });

  it("goes to attract if everyone left", () => {
    const exhibit = exhibitIn("playing").loseCamera(5).run(2, 0);
    expect(exhibit.changes).toEqual(["playing → camera_lost", "camera_lost → attract"]);
  });

  it("goes to attract after a long time, even with people there", () => {
    const exhibit = exhibitIn("playing").loseCamera(CAMERA_BACK_WITHIN_SECONDS + 1);
    expect(exhibit.run(1 / 60, 2).shell.state).toBe("attract");
  });

  it("does what staff asked once the camera is back, however long that takes", () => {
    const exhibit = exhibitIn("camera_lost");
    exhibit.shell.staffChooseMode("dots");
    expect(exhibit.shell.state).toBe("camera_lost");
    exhibit.loseCamera(CAMERA_BACK_WITHIN_SECONDS * 2).run(1 / 60, 0);
    expect([exhibit.shell.state, exhibit.shell.mode]).toEqual(["intro", "dots"]);
  });
});

describe("when the page loads (SH-13)", () => {
  it("starts in attract and doesn't flash camera_lost while vision connects", () => {
    const exhibit = new Exhibit();
    exhibit.loseCamera(1).run(1, 0);
    expect(exhibit.shell.state).toBe("attract");
    expect(exhibit.changes).toEqual([]);
  });

  it("says so if vision never sends anything", () => {
    const exhibit = new Exhibit().loseCamera(FIRST_DETECTIONS_WITHIN_SECONDS + A_MOMENT);
    expect(exhibit.shell.state).toBe("camera_lost");
  });

  it("skips the tutorial for people already there, but not for the next group", () => {
    const exhibit = new Exhibit().loseCamera(0.5).run(1, 2);
    expect(exhibit.shell.state).toBe("lobby");
    exhibit.run(MENU_EMPTY_SECONDS + 1, 0).run(1, 2);
    expect(exhibit.shell.state).toBe("tutorial");
  });

  it("goes straight to the locked mode for people already there", () => {
    const exhibit = new Exhibit();
    exhibit.shell.setLockedMode("constellation");
    expect(exhibit.run(1, 2).shell.state).toBe("intro");
  });
});
