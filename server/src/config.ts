/**
 * Server settings, read from environment variables with safe defaults.
 *
 *   PORT       HTTP and WebSocket port (default 8080).
 *   HOST       Address to listen on (default 127.0.0.1, this machine only).
 *              Set HOST=0.0.0.0 on the exhibit workstation so staff phones on
 *              the staff network can open the operator panel. The server must
 *              never be exposed to the internet (SPEC.md S-5).
 *   DATA_DIR   Where configuration and calibration are stored (default ./data).
 *   PANEL_PASSWORD
 *              Staff password for the operator panel (SPEC.md P-6). Needed to
 *              see camera images and change settings. If unset, nobody can log
 *              in: the panel still works, but those parts stay locked.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  panelPassword?: string;
  /** From the VERSION file of an installed copy, or "dev". */
  version: string;
  /** Built game page (game/dist), served at "/". */
  gameDir: string;
  /** Built operator panel (panel/dist), served at "/panel/". */
  panelDir: string;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const versionFile = join(REPO_ROOT, "VERSION");
  return {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? "127.0.0.1",
    dataDir: resolve(env.DATA_DIR ?? join(REPO_ROOT, "data")),
    ...(env.PANEL_PASSWORD ? { panelPassword: env.PANEL_PASSWORD } : {}),
    version: existsSync(versionFile) ? readFileSync(versionFile, "utf8").trim() : "dev",
    gameDir: join(REPO_ROOT, "game", "dist"),
    panelDir: join(REPO_ROOT, "panel", "dist"),
  };
}
