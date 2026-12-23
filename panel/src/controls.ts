/**
 * Which controls can be used right now, and why not (SPEC.md P-2 to P-4).
 * A control whose component isn't connected is disabled with a reason, so
 * staff know what to fix instead of tapping a button that does nothing.
 */
import type { Status } from "@blsc/contract";
import type { Overview } from "./status.ts";

export interface Control {
  enabled: boolean;
  /** Why the control is disabled. Empty when it is enabled. */
  reason: string;
}

export interface Controls {
  /** Mode picker, reset and how-it-works: the game handles these. */
  game: Control;
  /** Detector picker, re-learn background and find corners: vision handles these. */
  vision: Control;
  /** Accepting corners: the server stores them, so only the server is needed. */
  acceptCorners: Control;
}

const ENABLED: Control = { enabled: true, reason: "" };
const NO_SERVER: Control = { enabled: false, reason: "Not connected to the server." };

export function controlStates(serverConnected: boolean, view: Overview): Controls {
  if (!serverConnected) return { game: NO_SERVER, vision: NO_SERVER, acceptCorners: NO_SERVER };
  return {
    game: view.game.connected
      ? ENABLED
      : { enabled: false, reason: "Game not connected. Is the game page open?" },
    vision: view.vision.connected
      ? ENABLED
      : { enabled: false, reason: "Vision not connected. Is vision running?" },
    acceptCorners: ENABLED,
  };
}

/** One choice in the mode or detector picker. */
export interface Choice {
  id: string;
  label: string;
  /** Extra text under the label, e.g. the mode's category and description. */
  detail: string;
  /** True for the mode or detector that is active now. */
  current: boolean;
}

/**
 * Whether a game is on the wall: being introduced or played. `status.mode`
 * alone can't say, because between games it keeps the last one played.
 * A paused game (camera_lost) doesn't count: the panel can't tell whether
 * the pause began during a game or in the lobby.
 */
export function isGameOn(game: Status | undefined): boolean {
  return game?.shell_state === "intro" || game?.shell_state === "playing";
}

/** The game's modes, from its status heartbeat (G-2). */
export function modeChoices(game: Status | undefined): Choice[] {
  return (game?.modes ?? []).map((mode) => ({
    id: mode.id,
    label: mode.name,
    detail: mode.description ? `${mode.category}: ${mode.description}` : mode.category,
    current: isGameOn(game) && mode.id === game?.mode,
  }));
}

/** Vision's detectors, from its status heartbeat (V-6). */
export function detectorChoices(vision: Status | undefined): Choice[] {
  return (vision?.detectors ?? []).map((id) => ({
    id,
    label: id,
    detail: "",
    current: id === vision?.detector,
  }));
}
