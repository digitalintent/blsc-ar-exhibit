/**
 * What the Today view says and offers: what is showing now in plain words,
 * and which buttons would do something (SPEC.md P-10). No DOM, so it can be
 * tested.
 */
import type { Status } from "@blsc/contract";
import { isGameOn } from "./controls.ts";
import { MARKER_CHECK_MODE } from "./settings.ts";
import type { Overview } from "./status.ts";

export interface NowShowing {
  headline: string;
  /** Anything else worth knowing, such as a lock. */
  notes: string[];
}

/** The settings this needs. The server sends them to every panel, logged in or not. */
export interface ShellSettings {
  locked_mode: string | null;
  floor_choices: boolean;
  sound: boolean;
  volume: number;
}

export function nowShowing(
  serverConnected: boolean,
  view: Overview,
  settings: ShellSettings | undefined,
): NowShowing {
  if (!serverConnected) return { headline: "Not known: can't reach the exhibit.", notes: [] };
  if (!view.game.connected) return { headline: "Not known: the game isn't running.", notes: [] };
  const game = view.game.status;
  const notes: string[] = [];
  const locked = settings?.locked_mode;
  if (locked) notes.push(`Locked to ${nameOf(game, locked)}: there's no lobby.`);
  if (game?.explain_view) notes.push("The camera view is showing on the wall.");
  if (settings && (!settings.sound || settings.volume === 0)) notes.push("The sound is off.");
  return { headline: headline(game, settings), notes };
}

function headline(game: Status | undefined, settings: ShellSettings | undefined): string {
  const name = game?.mode ? nameOf(game, game.mode) : "A game";
  switch (game?.shell_state) {
    case "attract":
      return "The opening screen, waiting for people to step on.";
    case "tutorial":
      return "The tutorial for a new group.";
    case "lobby":
      return settings?.floor_choices === false
        ? "The lobby: the next game starts by itself."
        : "The lobby: visitors are choosing a game.";
    case "intro":
      return `${name} is about to start.`;
    case "playing":
      return `${name} is being played.`;
    case "wrap_up":
      return `The result of ${name}.`;
    case "camera_lost":
      return "Paused: the game can't see the floor.";
    default:
      return "Not known yet.";
  }
}

/** The mode's name from the game's list, or its id if it isn't listed. */
function nameOf(game: Status | undefined, id: string): string {
  const name = game?.modes?.find((mode) => mode.id === id)?.name ?? id;
  return id === MARKER_CHECK_MODE ? `${name} (the marker check)` : name;
}

/** After staff close the exhibit, losing the connection is what they asked for. */
export const CLOSED: NowShowing = {
  headline: "The arcade is closed.",
  notes: ["To start it again, double-click its shortcut on the exhibit's computer."],
};

/**
 * Where "Close the arcade" has got to. "asked" becomes "closed" when the
 * connection drops, and either is over once we're connected afresh.
 */
export type Closing = "no" | "asked" | "closed";

export function afterConnectionChange(closing: Closing, connected: boolean): Closing {
  if (connected) return "no";
  return closing === "no" ? "no" : "closed";
}

/** Which of restart, end and lobby the game would act on now. */
export interface ShellActions {
  restart: boolean;
  end: boolean;
  lobby: boolean;
  /** Why some of them are off, or empty. */
  hint: string;
}

export function shellActions(
  serverConnected: boolean,
  view: Overview,
  lockedMode: string | null,
): ShellActions {
  if (!serverConnected || !view.game.connected) {
    return { restart: false, end: false, lobby: false, hint: "" };
  }
  const game = view.game.status;
  const state = game?.shell_state;
  const hints: string[] = [];
  if (!isGameOn(game)) hints.push("Restart and end work while a game is on.");
  if (lockedMode !== null) hints.push("There's no lobby while the exhibit is locked to one game.");
  return {
    restart: isGameOn(game),
    // The game ignores "end" during the intro.
    end: state === "playing",
    lobby:
      state !== undefined && state !== "lobby" && state !== "camera_lost" && lockedMode === null,
    hint: hints.join(" "),
  };
}
