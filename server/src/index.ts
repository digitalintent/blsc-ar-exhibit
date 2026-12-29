// Entry point: `pnpm --filter @blsc/server start` (or `pnpm dev` for everything).
import { panelAddresses } from "./addresses.ts";
import { readConfig } from "./config.ts";
import { startServer } from "./server.ts";

const config = readConfig();
// The supervisor (ops/) starts the server with a channel for messages. Without
// one, nothing can close the whole exhibit.
const supervised = process.env.SUPERVISED === "1" && process.send !== undefined;
const server = await startServer(
  config,
  supervised ? { closeExhibit: () => process.send?.("close") } : {},
);
console.log(`Version ${config.version}`);
console.log(`Server listening on http://${config.host}:${server.port}`);
console.log(`  game:   http://${config.host}:${server.port}/`);
console.log(`  panel:  http://${config.host}:${server.port}/panel/`);
console.log(`  socket: ws://${config.host}:${server.port}/ws`);
// Only in the log, never on the wall, where visitors would see it.
const phones = panelAddresses(config.host, server.port);
console.log(
  `  panel from staff phones: ${phones.join(" or ") || "none, only this computer can connect"}`,
);

// If the supervisor is gone, stop too: a server left behind would hold the port.
if (supervised) process.on("disconnect", () => void server.close().then(() => process.exit(0)));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void server.close().then(() => process.exit(0));
  });
}
