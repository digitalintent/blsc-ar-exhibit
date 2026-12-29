/**
 * Every message the operator panel sends (SPEC.md C-4, P-2 to P-6), built in
 * one place so each control's message is easy to find and test.
 */
import {
  createMessage,
  type Corners,
  type ExhibitSettingsChange,
  type MessageOf,
} from "@blsc/contract";

/** Switch the game to another mode (P-2). */
export function setMode(mode: string): MessageOf<"set_mode"> {
  return createMessage("set_mode", { mode });
}

/** Restart the current mode from the beginning (P-2). */
export function resetMode(): MessageOf<"reset_mode"> {
  return createMessage("reset_mode", {});
}

/** End the current game (P-9). */
export function endGame(): MessageOf<"end_game"> {
  return createMessage("end_game", {});
}

/** Take the exhibit to the lobby (P-9). */
export function goToLobby(): MessageOf<"go_to_lobby"> {
  return createMessage("go_to_lobby", {});
}

/** Close the whole exhibit (P-12). */
export function closeExhibit(): MessageOf<"close_exhibit"> {
  return createMessage("close_exhibit", {});
}

/** Show or hide the camera view on the wall (P-2, G-9). */
export function setExplainView(enabled: boolean): MessageOf<"set_explain_view"> {
  return createMessage("set_explain_view", { enabled });
}

/** Send camera pictures to this panel only, or stop (P-14). */
export function setPreview(enabled: boolean): MessageOf<"set_preview"> {
  return createMessage("set_preview", { enabled });
}

/** Switch vision to another detector (P-3). */
export function setDetector(detector: string): MessageOf<"set_detector"> {
  return createMessage("set_detector", { detector });
}

/** Ask vision to re-learn the empty floor (P-3). */
export function relearnBackground(): MessageOf<"relearn_background"> {
  return createMessage("relearn_background", {});
}

/** Ask vision to find the tape corners (P-4). */
export function requestCorners(): MessageOf<"request_corners"> {
  return createMessage("request_corners", {});
}

/** Accept corners as the calibration (P-4). The server stores them. */
export function setCalibration(corners: Corners): MessageOf<"set_calibration"> {
  return createMessage("set_calibration", { corners });
}

/** Log in with the staff password (P-6). */
export function auth(password: string): MessageOf<"auth"> {
  return createMessage("auth", { password });
}

/** Change some settings (C-4b). Each key given replaces the stored one whole. */
export function updateSettings(settings: ExhibitSettingsChange): MessageOf<"update_settings"> {
  return createMessage("update_settings", { settings });
}
