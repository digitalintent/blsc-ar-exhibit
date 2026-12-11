// Exhibit run mode: `pnpm exhibit` (or `node ops/src/main.ts`).
//
// Starts the server, vision and the kiosk browser, restarts any of them that
// stops, and writes logs to LOG_DIR. Stop it with Ctrl+C. Options:
//
//   --no-browser   don't open the kiosk browser (for testing, or a headless run)
//
// Settings come from DATA_DIR/exhibit.env; see docs/exhibit-setup.md.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { findBrowser } from "./browser.ts";
import { browserChild, serverChild, visionChild } from "./children.ts";
import { readExhibitConfig } from "./config.ts";
import { createLogBook } from "./logbook.ts";
import { Supervisor, type ChildSpec } from "./supervisor.ts";

if (process.argv.includes("--help")) {
  console.log("Usage: pnpm exhibit [--no-browser]. Setup and settings: docs/exhibit-setup.md");
  process.exit(0);
}

const config = readExhibitConfig();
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
if (!existsSync(join(config.repoRoot, "game", "dist", "index.html"))) {
  note("The game isn't built: run `pnpm build`, or the projector will show an error page");
}

const children: ChildSpec[] = [serverChild(config), visionChild(config)];
if (config.openBrowser) {
  const browser = findBrowser(process.platform, config.env);
  if (browser) children.push(browserChild(config, browser));
  else
    note(
      "No Chrome, Chromium or Edge found: set KIOSK_BROWSER to its full path. Running without it.",
    );
} else {
  note("Not opening a browser");
}

const supervisor = new Supervisor(children, { logs });
supervisor.start();

async function shutDown(reason: string, exitCode: number): Promise<void> {
  note(`${reason}, shutting down`);
  await supervisor.stop();
  process.exit(exitCode);
}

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
