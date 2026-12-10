/**
 * The operator panel page (SPEC.md 7.4). WALKING SKELETON: shows component
 * status only. Controls (P-2 to P-4) come next.
 */
import { browserServerUrl, connect } from "@blsc/client";
import { statusRows } from "./status.ts";

const serverLine = document.querySelector<HTMLElement>("#server")!;
const table = document.querySelector<HTMLElement>("#components")!;

connect({
  url: browserServerUrl(window.location),
  component: "panel",
  onConnectionChange: (connected) => {
    serverLine.textContent = connected ? "Server connected" : "Server not reachable, retrying…";
    if (!connected) table.replaceChildren();
  },
  onMessage: (message) => {
    if (message.type !== "connections") return;
    table.replaceChildren(
      ...statusRows(message).map((row) => {
        const tr = document.createElement("tr");
        for (const text of [row.component, row.state, row.details]) {
          const td = document.createElement("td");
          td.textContent = text; // textContent, never innerHTML: names come from the network
          tr.append(td);
        }
        tr.className = row.state;
        return tr;
      }),
    );
  },
});
