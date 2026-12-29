/**
 * Turns a `connections` message into what the panel shows about the exhibit
 * (SPEC.md P-5, S-4). Kept separate from the page so it can be tested without
 * a browser.
 */
import type { Connections, Status } from "@blsc/contract";

export type State = "ok" | "problem" | "missing";

/** What the panel knows about one component. */
export interface ComponentView {
  connected: boolean;
  /** Its latest status heartbeat, if it has sent one. */
  status?: Status;
}

/** What the panel knows about the whole exhibit. */
export interface Overview {
  vision: ComponentView;
  game: ComponentView;
  /** Other connected clients, such as developer tools, by display name. */
  others: string[];
}

/** One line of the status table: a label, its value and a colour. */
export interface Row {
  label: string;
  value: string;
  state: State;
}

/** Nothing connected: what the panel shows before it hears from the server. */
export const NOTHING_CONNECTED: Overview = {
  vision: { connected: false },
  game: { connected: false },
  others: [],
};

export function overview(message: Connections): Overview {
  const find = (component: "vision" | "game"): ComponentView => {
    const entry = message.components.find((c) => c.component === component);
    if (!entry) return { connected: false };
    return entry.status ? { connected: true, status: entry.status } : { connected: true };
  };

  const others = message.components
    .filter((c) => c.component !== "vision" && c.component !== "game" && c.component !== "panel")
    .map((c) => (c.name ? `${c.component} (${c.name})` : c.component));

  return { vision: find("vision"), game: find("game"), others };
}

/** The few things worth seeing all the time, for the top bar. */
export function healthRows(serverConnected: boolean, view: Overview): Row[] {
  if (!serverConnected) return [{ label: "Server", value: "reconnecting…", state: "missing" }];
  const vision = view.vision.status;
  const component = (label: string, { connected, status }: ComponentView): Row => {
    if (!connected) return { label, value: "off", state: "missing" };
    return status && !status.ok
      ? { label, value: "problem", state: "problem" }
      : { label, value: "OK", state: "ok" };
  };
  const rows: Row[] = [
    { label: "Server", value: "OK", state: "ok" },
    component("Game", view.game),
    component("Vision", view.vision),
  ];
  if (vision?.camera_connected !== undefined) {
    rows.push(
      vision.camera_starting
        ? { label: "Camera", value: "starting…", state: "problem" }
        : vision.camera_connected
          ? { label: "Camera", value: "OK", state: "ok" }
          : { label: "Camera", value: "none", state: "problem" },
    );
  }
  if (vision?.detection_rate !== undefined) {
    rows.push({
      label: "Detections",
      value: `${vision.detection_rate.toFixed(0)}/s`,
      state: vision.detection_rate > 0 ? "ok" : "problem",
    });
  }
  return rows;
}

/** What the camera is doing, in words, beside the camera setting. */
export function cameraState(serverConnected: boolean, view: Overview): string {
  const vision = view.vision.status;
  if (!serverConnected || !vision || vision.cameras === undefined) return "";
  if (vision.camera_starting) {
    return "The camera is starting. This can take half a minute. Keep the floor empty.";
  }
  return vision.camera_connected ? "The camera is working." : "No picture from the camera.";
}

/** Anything wrong, in full sentences, for the banner under the top bar. */
export function problems(serverConnected: boolean, view: Overview): string[] {
  if (!serverConnected) return ["Can't reach the server. Trying again…"];
  const found: string[] = [];
  for (const [name, { status }] of [
    ["Game", view.game],
    ["Vision", view.vision],
  ] as const) {
    if (status && !status.ok) found.push(`${name}: ${status.message ?? "problem, no details"}`);
  }
  // While the camera starts, its controls haven't been locked yet.
  const vision = view.vision.status;
  if (vision?.camera_controls_locked === false && !vision.camera_starting) {
    found.push("The camera's exposure and focus aren't locked, so the picture may drift.");
  }
  return found;
}

/** What each state of the shell (SPEC.md SH-1) is called on the panel. */
const SHELL_STATES: Record<NonNullable<Status["shell_state"]>, string> = {
  attract: "Opening screen",
  tutorial: "Tutorial",
  lobby: "Lobby",
  intro: "Game intro",
  playing: "A game",
  wrap_up: "Result",
  camera_lost: "Paused: no camera",
};

/** The status table (P-5). Every row is always there, so gaps are obvious. */
export function statusRows(view: Overview): Row[] {
  const vision = view.vision.status;
  const game = view.game.status;
  const rows: Row[] = [componentRow("Vision", view.vision), componentRow("Game", view.game)];

  // Camera details come from vision, so without vision they're unknown.
  rows.push(
    vision?.camera_connected === undefined
      ? unknown("Camera")
      : vision.camera_starting
        ? { label: "Camera", value: "Starting…", state: "problem" }
        : vision.camera_connected
          ? { label: "Camera", value: "Connected", state: "ok" }
          : { label: "Camera", value: "NOT connected", state: "problem" },
  );
  rows.push(
    vision?.camera_controls_locked === undefined
      ? unknown("Camera controls")
      : vision.camera_controls_locked
        ? { label: "Camera controls", value: "Locked", state: "ok" }
        : {
            label: "Camera controls",
            value: "Not locked (picture may drift)",
            state: "problem",
          },
  );
  rows.push(
    vision?.detector
      ? { label: "Detector", value: vision.detector, state: "ok" }
      : unknown("Detector"),
  );
  rows.push(
    vision?.detection_rate === undefined
      ? unknown("Detection rate")
      : {
          label: "Detection rate",
          value: `${vision.detection_rate.toFixed(0)} per second`,
          state: vision.detection_rate > 0 ? "ok" : "problem",
        },
  );

  rows.push(game?.mode ? { label: "Mode", value: modeName(game), state: "ok" } : unknown("Mode"));
  rows.push(
    game?.shell_state
      ? { label: "Now showing", value: SHELL_STATES[game.shell_state], state: "ok" }
      : unknown("Now showing"),
  );
  rows.push(
    game?.explain_view === undefined
      ? unknown("Camera view")
      : { label: "Camera view", value: game.explain_view ? "On" : "Off", state: "ok" },
  );

  for (const name of view.others) rows.push({ label: name, value: "Connected", state: "ok" });
  return rows;
}

function componentRow(label: string, component: ComponentView): Row {
  if (!component.connected) return { label, value: "Not connected", state: "missing" };
  const status = component.status;
  if (status && !status.ok) {
    return { label, value: `Problem: ${status.message ?? "no details"}`, state: "problem" };
  }
  return {
    label,
    value: status?.message ? `Connected: ${status.message}` : "Connected",
    state: "ok",
  };
}

function unknown(label: string): Row {
  return { label, value: "Unknown", state: "missing" };
}

/** The mode's display name from the game's list, or its id if it isn't listed. */
function modeName(game: Status): string {
  const info = game.modes?.find((m) => m.id === game.mode);
  return info ? info.name : (game.mode ?? "");
}
