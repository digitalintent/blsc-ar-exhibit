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
 * - `staffOnly`: the server refuses it unless it comes from a panel that has
 *   logged in (SPEC.md P-6).
 * - `cameraImage`: it may hold a camera picture. The game receives it only if it
 *   runs on this computer (SPEC.md P-6).
 *
 * Panels receive nothing until they have logged in, apart from replies to what
 * they sent (hub.ts, `mayReceive`).
 */
export interface Route {
  to: readonly Component[];
  handledByServer?: boolean;
  staffOnly?: boolean;
  cameraImage?: boolean;
}

export const ROUTES: Record<MessageType, Route> = {
  // Clients describe themselves to the server. Not relayed.
  hello: { to: [], handledByServer: true },
  status: { to: [], handledByServer: true },

  // Staff log in on the panel (SPEC.md P-6) and change settings (S-3). The
  // server answers these itself.
  auth: { to: [], handledByServer: true },
  update_settings: { to: [], handledByServer: true, staffOnly: true },

  // Staff close the whole exhibit (P-12). The server passes it to the supervisor.
  close_exhibit: { to: [], handledByServer: true, staffOnly: true },

  // Only the server sends these. Dropped if a client sends them.
  connections: { to: [] },
  auth_result: { to: [] },
  settings: { to: [] },
  error: { to: [] },

  // Vision (or a stand-in source) → game.
  detections: { to: ["game"] },
  // Camera-derived images. What visitors may see goes to the game on this
  // computer (SPEC.md C-4a, P-6). The real picture goes only to panels that have
  // logged in and asked for a preview (P-14).
  explain_frame: { to: ["game"], cameraImage: true },
  preview_frame: { to: ["panel"], cameraImage: true },

  // Operator panel → game.
  set_mode: { to: ["game"], staffOnly: true },
  reset_mode: { to: ["game"], staffOnly: true },
  end_game: { to: ["game"], staffOnly: true },
  go_to_lobby: { to: ["game"], staffOnly: true },

  // Operator panel → vision.
  set_detector: { to: ["vision"], staffOnly: true },
  relearn_background: { to: ["vision"], staffOnly: true },
  request_corners: { to: ["vision"], staffOnly: true },

  // Calibration: vision finds corners, staff accept them on the panel, the
  // server stores the accepted corners and passes them to the game.
  corners_result: { to: ["panel", "game"] },
  set_calibration: { to: ["game"], handledByServer: true, staffOnly: true },

  // Camera view: the game shows it. The server remembers it, for a game that
  // connects later, and tells vision itself, because a mode can also need the
  // pictures (hub.ts, `updatePictures`).
  set_explain_view: { to: ["game"], handledByServer: true, staffOnly: true },
  // Pictures on one panel only. The server tells vision, never the game.
  set_preview: { to: [], handledByServer: true, staffOnly: true },
};
