/**
 * Who receives each message type. This is the whole of the server's relay
 * logic, and it matches the "From → to" column in contract/README.md.
 *
 * The server never looks inside a message to decide where it goes, only at
 * its type. It holds no game logic (SPEC.md section 5).
 */
import type { MessageType } from "@blsc/contract";

type Component = "vision" | "game" | "panel" | "server" | "tool";

/**
 * - `to`: components that receive this message.
 * - `handledByServer`: the server reads it itself (hello, status, calibration).
 */
export interface Route {
  to: readonly Component[];
  handledByServer?: boolean;
}

export const ROUTES: Record<MessageType, Route> = {
  // Clients describe themselves to the server. Not relayed.
  hello: { to: [], handledByServer: true },
  status: { to: [], handledByServer: true },
  // Only the server sends this. Dropped if a client sends it.
  connections: { to: [] },

  // Vision (or a stand-in source) → game.
  detections: { to: ["game"] },
  // Camera-derived images go to the game only. Panels will receive them once
  // the panel password check exists (SPEC.md P-6, C-4a).
  explain_frame: { to: ["game"] },

  // Operator panel → game.
  set_mode: { to: ["game"] },
  reset_mode: { to: ["game"] },

  // Operator panel → vision.
  set_detector: { to: ["vision"] },
  relearn_background: { to: ["vision"] },
  request_corners: { to: ["vision"] },

  // Calibration: vision finds corners, staff accept them on the panel, the
  // server stores the accepted corners and passes them to the game.
  corners_result: { to: ["panel", "game"] },
  set_calibration: { to: ["game"], handledByServer: true },

  // How-it-works view: the game shows it, vision starts or stops explain frames.
  set_explain_view: { to: ["game", "vision"] },
};
