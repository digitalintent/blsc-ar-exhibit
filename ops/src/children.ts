/**
 * The three children the exhibit runs: the server, vision and the kiosk browser.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { kioskArgs } from "./browser.ts";
import type { ExhibitConfig } from "./config.ts";
import type { ChildSpec } from "./supervisor.ts";

export function serverChild(config: ExhibitConfig): ChildSpec {
  return {
    name: "server",
    command: process.execPath, // the same Node that runs the supervisor
    args: [join(config.repoRoot, "server", "src", "index.ts")],
    env: config.env,
    cwd: config.repoRoot,
  };
}

/**
 * Vision runs with the Python in vision/.venv (made by `uv sync --directory
 * vision`), so the pid we log is vision's own. Without it, we fall back to uv.
 */
export function visionChild(config: ExhibitConfig, exists = existsSync): ChildSpec {
  const visionDir = join(config.repoRoot, "vision");
  const python =
    process.platform === "win32"
      ? join(visionDir, ".venv", "Scripts", "python.exe")
      : join(visionDir, ".venv", "bin", "python");
  const visionArgs = [
    "-m",
    "vision",
    "--server",
    `${wsUrl(config.localUrl)}/ws`,
    ...config.visionArgs,
  ];
  return {
    name: "vision",
    ...(exists(python)
      ? { command: python, args: visionArgs }
      : { command: "uv", args: ["run", "--directory", visionDir, "python", ...visionArgs] }),
    env: config.env,
    cwd: visionDir,
  };
}

export function browserChild(config: ExhibitConfig, browser: string): ChildSpec {
  const gameUrl = `${config.localUrl}/`;
  return {
    name: "browser",
    command: browser,
    args: kioskArgs(browser, gameUrl, join(config.dataDir, "kiosk-profile"), config.browserArgs),
    env: config.env,
    // Open the game only once the server answers, or the page would show an error.
    beforeStart: (signal) => waitForServer(gameUrl, signal),
  };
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
