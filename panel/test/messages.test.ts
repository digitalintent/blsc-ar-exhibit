import { describe, expect, it } from "vitest";
import { validateMessage, type Corners } from "@blsc/contract";
import * as send from "../src/messages.ts";

const corners: Corners = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.9, 0.9],
  [0.1, 0.9],
];

// Each control's message, and that the contract accepts it (issue #15).
const cases = [
  ["mode picker", send.setMode("dots"), { v: 0, type: "set_mode", mode: "dots" }],
  ["close exhibit", send.closeExhibit(), { v: 0, type: "close_exhibit" }],
  ["end game", send.endGame(), { v: 0, type: "end_game" }],
  ["go to lobby", send.goToLobby(), { v: 0, type: "go_to_lobby" }],
  ["reset mode", send.resetMode(), { v: 0, type: "reset_mode" }],
  ["preview on", send.setPreview(true), { v: 0, type: "set_preview", enabled: true }],
  ["camera view on", send.setExplainView(true), { v: 0, type: "set_explain_view", enabled: true }],
  [
    "camera view off",
    send.setExplainView(false),
    { v: 0, type: "set_explain_view", enabled: false },
  ],
  [
    "detector picker",
    send.setDetector("background"),
    { v: 0, type: "set_detector", detector: "background" },
  ],
  ["re-learn background", send.relearnBackground(), { v: 0, type: "relearn_background" }],
  ["find corners", send.requestCorners(), { v: 0, type: "request_corners" }],
  ["accept corners", send.setCalibration(corners), { v: 0, type: "set_calibration", corners }],
  ["log in", send.auth("secret"), { v: 0, type: "auth", password: "secret" }],
  [
    "save settings",
    send.updateSettings({ floor: { width: 5, height: 4 } }),
    { v: 0, type: "update_settings", settings: { floor: { width: 5, height: 4 } } },
  ],
] as const;

describe("panel messages", () => {
  it.each(cases)("%s sends a valid message", (_name, message, expected) => {
    expect(message).toEqual(expected);
    expect(validateMessage(message).ok).toBe(true);
  });
});
