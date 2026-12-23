/**
 * What staff have asked for and are waiting to see happen. A click shows as
 * "waiting" at once, then as done when the game's or vision's own status says
 * so. That way the panel never claims something that didn't happen.
 */
import { isGameOn } from "./controls.ts";
import type { Overview } from "./status.ts";

export type Request =
  | { kind: "mode"; id: string }
  | { kind: "detector"; id: string }
  | { kind: "explain"; on: boolean }
  | { kind: "end" }
  | { kind: "lobby" };

/** How long to wait before telling staff that nothing happened. */
export const REQUEST_TIMEOUT_MS = 4000;

/** Whether the exhibit's status shows that the request has taken effect. */
export function isDone(request: Request, view: Overview): boolean {
  switch (request.kind) {
    case "mode":
      // With the camera lost the game takes the choice and starts it later.
      return (
        view.game.status?.mode === request.id &&
        (isGameOn(view.game.status) || view.game.status.shell_state === "camera_lost")
      );
    case "detector":
      return view.vision.status?.detector === request.id;
    case "explain":
      return view.game.status?.explain_view === request.on;
    case "end":
      return view.game.connected && view.game.status?.shell_state !== "playing";
    case "lobby":
      return view.game.status?.shell_state === "lobby";
  }
}

/**
 * Whether a click needs no message, because the exhibit is already doing it.
 * This differs from `isDone` for a paused game: the last game played may not
 * be the one that will carry on, so the choice is still sent.
 */
export function nothingToDo(request: Request, view: Overview): boolean {
  if (request.kind === "mode" && !isGameOn(view.game.status)) return false;
  return isDone(request, view);
}

/** What to tell staff when a request got no answer. */
export function timeoutMessage(request: Request): string {
  const who = request.kind === "detector" ? "Vision" : "The game";
  return `${who} didn't respond. Check it's running, then try again.`;
}
