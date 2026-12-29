// Exhibit run mode: `pnpm exhibit` (or `node ops/src/main.ts`).
//
// Starts the server, vision and the kiosk browser, restarts any of them that
// stops, and writes logs to LOG_DIR. Stop it with Ctrl+C, the panel's "Close the
// arcade" button or close.ts. Options:
//
//   --no-browser   don't open the kiosk browser (for testing, or a headless run)
//
// Settings come from DATA_DIR/exhibit.env; see docs/exhibit-setup.md.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { findBrowser } from "./browser.ts";
import { browserChild, serverChild, visionChild } from "./children.ts";
import { readExhibitConfig } from "./config.ts";
import { takeControl } from "./control.ts";
import { closeLeftoverBrowser } from "./leftover.ts";
import { createLogBook } from "./logbook.ts";
import { PORT_TAKEN_EXIT_CODE, waitUntilFree } from "./port.ts";
import { Supervisor, type ChildSpec } from "./supervisor.ts";

if (process.argv.includes("--help")) {
  console.log("Usage: pnpm exhibit [--no-browser]. Setup and settings: docs/exhibit-setup.md");
  process.exit(0);
}

const config = readExhibitConfig();
let closeRequested = false;
let close = () => void (closeRequested = true); // until there is something to close
if (!(await takeControl(config.dataDir, () => close()))) {
  console.log("The exhibit is already running.");
  process.exit(0);
}

const logs = createLogBook(config.logDir, { echo: true });
const note = (text: string) => logs.write("supervisor", text);

note(`Exhibit starting. Logs: ${config.logDir}`);
note(
  config.envFileFound
    ? `Settings from ${config.envFile}`
    : `No ${config.envFile}, using environment variables and defaults`,
);
note(
  `Game at ${config.localUrl}/, panel password ${config.env.PANEL_PASSWORD ? "set" : "NOT set"}`,
);
if (!(await waitUntilFree(config.localUrl))) {
  note(
    `Another program is already using ${config.localUrl}, probably another copy of the arcade. Close it, then start again.`,
  );
  process.exit(PORT_TAKEN_EXIT_CODE);
}
if (closeRequested) process.exit(0);
if (!existsSync(join(config.repoRoot, "game", "dist", "index.html"))) {
  note("The game isn't built: run `pnpm build`, or the projector will show an error page");
}

const children: ChildSpec[] = [
  serverChild(config, () => void shutDown("Closed from the panel", 0)),
  visionChild(config),
];
if (config.openBrowser) {
  const browser = findBrowser(process.platform, config.env);
  if (browser) children.push(browserChild(config, browser, note));
  else
    note(
      "No Chrome, Chromium or Edge found: set KIOSK_BROWSER to its full path. Running without it.",
    );
} else {
  note("Not opening a browser");
}

const supervisor = new Supervisor(children, { logs });
supervisor.start();

let shuttingDown = false;
async function shutDown(reason: string, exitCode: number): Promise<void> {
  if (shuttingDown) return; // a second request mustn't cut the first one short
  shuttingDown = true;
  note(`${reason}, shutting down`);
  await supervisor.stop();
  // Don't leave the game on the wall in a browser the supervisor lost track of.
  if (config.openBrowser) await closeLeftoverBrowser(config.kioskProfile, note);
  process.exit(exitCode);
}

close = () => void shutDown("Asked to close", 0);
if (closeRequested) close();

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.once(signal, () => void shutDown(`Got ${signal}`, 0));
}

// A bug in the supervisor itself: log it, stop the children and exit with an
// error, so whatever started us (Task Scheduler loop, systemd, launchd) starts
// everything again cleanly.
process.on("uncaughtException", (error) => {
  note(`Supervisor crashed: ${error.stack ?? String(error)}`);
  void shutDown("Supervisor error", 1);
});
