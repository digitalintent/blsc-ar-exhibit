/**
 * Turns the health of the server, game, vision and camera into plain advice
 * for whoever is on the floor today (SPEC.md P-11). The detailed messages
 * stay in the banner and the status table; this says what to do.
 */
import type { Overview } from "./status.ts";

export interface Advice {
  problem: string;
  action: string;
}

const RESTART =
  "If it isn't back in a minute, close the arcade and start it again from its shortcut.";
const INSTALLER = "If it stays, tell whoever installed the exhibit.";

export function advice(serverConnected: boolean, view: Overview): Advice[] {
  if (!serverConnected) {
    return [
      {
        problem: "This page can't reach the exhibit.",
        action:
          "Check the arcade has been started on its computer, and that this device is on the staff network.",
      },
    ];
  }

  const found: Advice[] = [];
  const game = view.game.status;
  if (!view.game.connected) {
    found.push({
      problem: "The game isn't running, so the wall may be blank or frozen.",
      action: `It restarts by itself. ${RESTART}`,
    });
  } else if (game && !game.ok) {
    found.push({
      problem: "The game reports a problem (see the message at the top).",
      action: `Look at the wall. If it's frozen or wrong for a minute, close the arcade and start it again. ${INSTALLER}`,
    });
  }

  const vision = view.vision.status;
  let visionProblem = true;
  if (!view.vision.connected) {
    found.push({
      problem: "Vision isn't running, so nobody can be seen.",
      action: `It restarts by itself. ${RESTART}`,
    });
  } else if (vision && !vision.ok && vision.camera_connected === false) {
    found.push({
      problem: "The camera isn't giving a picture.",
      action: `Check the camera's cable at both ends, or unplug it and plug it back in. Check the right camera is chosen in Setup. ${RESTART}`,
    });
  } else if (vision && !vision.ok) {
    found.push({
      problem: "Vision has trouble finding people (see the message at the top).",
      action: `Close the arcade and start it again. ${INSTALLER}`,
    });
  } else if (vision?.camera_starting) {
    found.push({
      problem: "The camera is starting, so nobody can be seen yet.",
      action: "Wait up to half a minute. Keep the floor empty meanwhile if you can.",
    });
  } else if (vision?.detection_rate === 0) {
    found.push({
      problem: "Vision is running but sending nothing.",
      action: RESTART,
    });
  } else {
    visionProblem = false;
  }

  // The game can lose the camera's messages while everything looks connected.
  if (!visionProblem && game?.shell_state === "camera_lost") {
    found.push({ problem: "The game has stopped hearing from vision.", action: RESTART });
  }
  if (vision?.camera_controls_locked === false && !vision.camera_starting) {
    found.push({
      problem: "The camera may change its own brightness or focus.",
      action: `The exhibit still runs. ${INSTALLER}`,
    });
  }
  return found;
}
