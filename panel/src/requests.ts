/**
 * What staff have asked for and are waiting to see happen. A click shows as
 * "waiting" at once, then as done when the game's or vision's own status says
 * so. That way the panel never claims something that didn't happen.
 */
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
      return view.game.status?.mode === request.id;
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

/** What to tell staff when a request got no answer. */
export function timeoutMessage(request: Request): string {
  const who = request.kind === "detector" ? "Vision" : "The game";
  return `${who} didn't respond. Check it's running, then try again.`;
}
