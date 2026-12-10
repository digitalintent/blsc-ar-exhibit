/**
 * Turns a `connections` message into rows for the status table (SPEC.md P-5).
 * Kept separate from the page so it can be tested without a browser.
 */
import type { Connections, Status } from "@blsc/contract";

export type State = "ok" | "problem" | "missing";

export interface Row {
  component: string;
  state: State;
  details: string;
}

/** Components the exhibit needs. They are listed even when not connected. */
const REQUIRED = ["vision", "game"] as const;

export function statusRows(message: Connections): Row[] {
  const rows: Row[] = [];

  for (const component of REQUIRED) {
    if (!message.components.some((c) => c.component === component)) {
      rows.push({ component, state: "missing", details: "Not connected" });
    }
  }

  for (const entry of message.components) {
    if (entry.component === "panel") continue; // don't list ourselves and other phones
    const name = entry.name ? `${entry.component} (${entry.name})` : entry.component;
    const status = entry.status;
    rows.push({
      component: name,
      state: status && !status.ok ? "problem" : "ok",
      details: status ? describe(status) : "Connected",
    });
  }

  return rows;
}

function describe(status: Status): string {
  const parts: string[] = [];
  if (status.message) parts.push(status.message);
  if (status.camera_connected !== undefined) {
    parts.push(status.camera_connected ? "camera connected" : "camera NOT connected");
  }
  if (status.detector) parts.push(`detector: ${status.detector}`);
  if (status.detection_rate !== undefined) {
    parts.push(`${status.detection_rate.toFixed(0)} detections/s`);
  }
  if (status.mode) parts.push(`mode: ${status.mode}`);
  return parts.join(", ") || "OK";
}
