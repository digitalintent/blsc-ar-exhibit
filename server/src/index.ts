// Entry point: `pnpm --filter @blsc/server start` (or `pnpm dev` for everything).
import { readConfig } from "./config.ts";
import { startServer } from "./server.ts";

const config = readConfig();
const server = await startServer(config);
console.log(`Server listening on http://${config.host}:${server.port}`);
console.log(`  game:   http://${config.host}:${server.port}/`);
console.log(`  panel:  http://${config.host}:${server.port}/panel/`);
console.log(`  socket: ws://${config.host}:${server.port}/ws`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void server.close().then(() => process.exit(0));
  });
}
