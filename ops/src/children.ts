/**
 * The three children the exhibit runs: the server, vision and the kiosk browser.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { kioskArgs } from "./browser.ts";
import type { ExhibitConfig } from "./config.ts";
import { closeLeftoverBrowser } from "./leftover.ts";
import type { ChildSpec } from "./supervisor.ts";
import type { Presence } from "./watch.ts";

/**
 * The game page reconnects within seconds of a reload or a server restart, so
 * half a minute without it means it isn't coming back by itself. A browser
 * that has only just started gets longer, for a slow computer.
 */
export const GAME_MISSING_MS = 30_000;
export const GAME_STARTUP_MS = 120_000;
const GAME_CHECK_EVERY_MS = 5_000;

/** `onClose` runs when staff press "Close the arcade" on the panel (SPEC.md P-12). */
export function serverChild(config: ExhibitConfig, onClose: () => void): ChildSpec {
  // An installed copy has the server as one bundled file (packaging/src/build.ts).
  const bundled = join(config.repoRoot, "server", "dist", "index.mjs");
  return {
    name: "server",
    command: process.execPath, // the same Node that runs the supervisor
    args: [existsSync(bundled) ? bundled : join(config.repoRoot, "server", "src", "index.ts")],
    env: { ...config.env, SUPERVISED: "1" }, // server/src/index.ts
    cwd: config.repoRoot,
    onMessage: (message) => {
      if (message === "close") onClose();
    },
  };
}

/**
 * Vision runs with the Python in vision/.venv (made by `uv sync --directory
 * vision`), so the pid we log is vision's own. An installed copy has its own
 * Python in runtime/ instead. Without either, we fall back to uv.
 */
export function visionChild(config: ExhibitConfig, exists = existsSync): ChildSpec {
  const visionDir = join(config.repoRoot, "vision");
  const runtime = join(config.repoRoot, "runtime", "python");
  const pythons =
    process.platform === "win32"
      ? [join(visionDir, ".venv", "Scripts", "python.exe"), join(runtime, "python.exe")]
      : [join(visionDir, ".venv", "bin", "python"), join(runtime, "bin", "python3")];
  const python = pythons.find((path) => exists(path));
  const visionArgs = [
    "-m",
    "vision",
    "--server",
    `${wsUrl(config.localUrl)}/ws`,
    ...config.visionArgs,
  ];
  return {
    name: "vision",
    ...(python
      ? { command: python, args: visionArgs }
      : { command: "uv", args: ["run", "--directory", visionDir, "python", ...visionArgs] }),
    // Where the installed Python finds vision. The venv knows already.
    env: { ...config.env, PYTHONPATH: join(visionDir, "src") },
    cwd: visionDir,
  };
}

export function browserChild(
  config: ExhibitConfig,
  browser: string,
  note: (text: string) => void = () => {},
): ChildSpec {
  const gameUrl = `${config.localUrl}/`;
  return {
    name: "browser",
    command: browser,
    args: kioskArgs(browser, gameUrl, config.kioskProfile, config.browserArgs),
    env: config.env,
    beforeStart: async (signal) => {
      await closeLeftoverBrowser(config.kioskProfile, note);
      // Open the game only once the server answers, or the page would show an error.
      await waitForServer(gameUrl, signal);
    },
    // A crashed page leaves the browser running, so ask the server about the page.
    watch: {
      what: "the game page",
      check: (signal) => gamePresence(config.localUrl, signal),
      everyMs: GAME_CHECK_EVERY_MS,
      missingMs: GAME_MISSING_MS,
      startupMs: GAME_STARTUP_MS,
    },
  };
}

/**
 * Whether the server has the game page. "unknown" if the server doesn't answer
 * properly: that's the server's problem, and restarting the browser won't help.
 */
export async function gamePresence(
  localUrl: string,
  signal: AbortSignal,
  timeoutMs = 2_000,
): Promise<Presence> {
  try {
    const response = await fetch(`${localUrl}/health`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    const { game } = (await response.json()) as { game?: unknown };
    if (!response.ok || typeof game !== "boolean") return "unknown";
    return game ? "present" : "missing";
  } catch {
    return "unknown";
  }
}

/** Resolve once anything answers at `url`. Rejects if `signal` aborts first. */
export async function waitForServer(
  url: string,
  signal: AbortSignal,
  everyMs = 500,
): Promise<void> {
  for (;;) {
    signal.throwIfAborted();
    try {
      const response = await fetch(url, { signal });
      await response.body?.cancel();
      return;
    } catch {
      await sleep(everyMs, undefined, { signal });
    }
  }
}

function wsUrl(httpUrl: string): string {
  return httpUrl.replace(/^http/, "ws");
}
