/**
 * Who receives each message type. This is the whole of the server's relay
 * logic, and it matches the "From → to" column in contract/README.md.
 *
 * The server never looks inside a message to decide where it goes, only at
 * its type (and, for camera images, who the receiver is). It holds
 * no game logic (SPEC.md section 5).
 */
import type { MessageType } from "@blsc/contract";

type Component = "vision" | "game" | "panel" | "server" | "tool";

/**
 * - `to`: components that receive this message.
 * - `handledByServer`: the server reads it itself (hello, status, auth, settings,
 *   calibration, the camera view switch, closing).
 * - `cameraImage`: it may hold a camera picture. Panels receive it only after
 *   logging in, and the game only if it runs on this computer (SPEC.md P-6).
 */
export interface Route {
  to: readonly Component[];
  handledByServer?: boolean;
  cameraImage?: boolean;
}

export const ROUTES: Record<MessageType, Route> = {
  // Clients describe themselves to the server. Not relayed.
  hello: { to: [], handledByServer: true },
  status: { to: [], handledByServer: true },

  // Staff log in on the panel (SPEC.md P-6) and change settings (S-3). The
  // server answers these itself.
  auth: { to: [], handledByServer: true },
  update_settings: { to: [], handledByServer: true },

  // Staff close the whole exhibit (P-12). The server passes it to the supervisor.
  close_exhibit: { to: [], handledByServer: true },

  // Only the server sends these. Dropped if a client sends them.
  connections: { to: [] },
  auth_result: { to: [] },
  settings: { to: [] },
  error: { to: [] },

  // Vision (or a stand-in source) → game.
  detections: { to: ["game"] },
  // Camera-derived images: the game on this computer, and panels that have
  // logged in (SPEC.md C-4a, P-6).
  explain_frame: { to: ["game", "panel"], cameraImage: true },

  // Operator panel → game.
  set_mode: { to: ["game"] },
  reset_mode: { to: ["game"] },
  end_game: { to: ["game"] },
  go_to_lobby: { to: ["game"] },

  // Operator panel → vision.
  set_detector: { to: ["vision"] },
  relearn_background: { to: ["vision"] },
  request_corners: { to: ["vision"] },

  // Calibration: vision finds corners, staff accept them on the panel, the
  // server stores the accepted corners and passes them to the game.
  corners_result: { to: ["panel", "game"] },
  set_calibration: { to: ["game"], handledByServer: true },

  // Camera view: the game shows it. The server remembers it, for a game that
  // connects later, and tells vision itself, because a mode can also need the
  // pictures (hub.ts, `updatePictures`).
  set_explain_view: { to: ["game"], handledByServer: true },
};
