/**
 * Exhibit settings, in one place: `DATA_DIR/exhibit.env` (see
 * ops/exhibit.env.example and docs/exhibit-setup.md).
 *
 * The file holds lines like `PANEL_PASSWORD=...`. An environment variable
 * with the same name wins over the file, which is handy for trying something
 * once. The real password lives only in the file on the workstation, never in
 * the repository.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export interface ExhibitConfig {
  repoRoot: string;
  dataDir: string;
  logDir: string;
  /** Path of the settings file, whether or not it exists. */
  envFile: string;
  envFileFound: boolean;
  port: number;
  /** The server address to use from this machine, e.g. http://127.0.0.1:8080. */
  localUrl: string;
  /** Environment for the children: everything from the file plus our own. */
  env: NodeJS.ProcessEnv;
  /** Extra options for vision, e.g. ["--source", "camera", "--camera", "1"]. */
  visionArgs: string[];
  /** The kiosk browser's own profile, apart from anyone's everyday browsing. */
  kioskProfile: string;
  /** Open the kiosk browser (off with --no-browser or KIOSK_BROWSER=none). */
  openBrowser: boolean;
  /** Extra browser flags, e.g. ["--window-position=1920,0"] for a second screen. */
  browserArgs: string[];
}

export const DEFAULT_VISION_ARGS = "--source camera";

export function readExhibitConfig(
  argv: string[] = process.argv.slice(2),
  processEnv: NodeJS.ProcessEnv = process.env,
  repoRoot: string = REPO_ROOT,
): ExhibitConfig {
  const dataDir = resolve(processEnv.DATA_DIR ?? join(repoRoot, "data"));
  const envFile = join(dataDir, "exhibit.env");
  const envFileFound = existsSync(envFile);
  const fromFile = envFileFound ? parseEnv(readFileSync(envFile, "utf8")) : {};
  const env: NodeJS.ProcessEnv = { ...fromFile, ...processEnv };

  const port = Number(env.PORT ?? 8080);
  return {
    repoRoot,
    dataDir,
    logDir: resolve(env.LOG_DIR ?? join(dataDir, "logs")),
    envFile,
    envFileFound,
    port,
    localUrl: `http://${localHost(env.HOST)}:${port}`,
    env: { ...env, DATA_DIR: dataDir, PORT: String(port), PYTHONUNBUFFERED: "1" },
    visionArgs: words(env.VISION_ARGS ?? DEFAULT_VISION_ARGS),
    kioskProfile: join(dataDir, "kiosk-profile"),
    openBrowser: !argv.includes("--no-browser") && env.KIOSK_BROWSER?.toLowerCase() !== "none",
    browserArgs: words(env.KIOSK_BROWSER_ARGS ?? ""),
  };
}

/**
 * The address to reach the server from this machine. A server listening on
 * every address (0.0.0.0) is reached at 127.0.0.1.
 */
export function localHost(host: string | undefined): string {
  if (!host || host === "0.0.0.0" || host === "::") return "127.0.0.1";
  return host.includes(":") ? `[${host}]` : host;
}

/** Split on spaces. Quotes aren't understood, so avoid paths with spaces. */
function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}
