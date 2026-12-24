/**
 * The kiosk browser that shows the game fullscreen on the projector (SPEC.md R-1).
 *
 * Any Chromium-based browser works: Google Chrome, Chromium or Microsoft Edge.
 * Set KIOSK_BROWSER to a full path to choose one, or KIOSK_BROWSER=none to open nothing.
 */
import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

/** Where each browser is usually installed, most preferred first. */
export function browserCandidates(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string[] {
  if (platform === "win32") {
    // Windows ignores case in variable names, but only in process.env itself.
    // This may be a copy, holding "ProgramFiles" or "PROGRAMFILES".
    const variable = (name: string) =>
      Object.entries(env).find(([key]) => key.toUpperCase() === name)?.[1];
    const programFiles = ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].map(variable);
    const installs = [
      "Google\\Chrome\\Application\\chrome.exe",
      "Microsoft\\Edge\\Application\\msedge.exe",
    ];
    return installs.flatMap((install) =>
      programFiles.filter((dir) => dir !== undefined).map((dir) => win32.join(dir, install)),
    );
  }
  if (platform === "darwin") {
    return ["Google Chrome", "Chromium", "Microsoft Edge"].map(
      (name) => `/Applications/${name}.app/Contents/MacOS/${name}`,
    );
  }
  // Linux: look for the usual command names on the PATH.
  const commands = [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "microsoft-edge",
  ];
  const dirs = (env.PATH ?? "").split(posix.delimiter).filter(Boolean);
  return commands.flatMap((command) => dirs.map((dir) => posix.join(dir, command)));
}

/**
 * The browser to open: KIOSK_BROWSER if set, otherwise the first one installed.
 * Returns undefined if there is none, or KIOSK_BROWSER is "none".
 */
export function findBrowser(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = existsSync,
): string | undefined {
  if (env.KIOSK_BROWSER)
    return env.KIOSK_BROWSER.toLowerCase() === "none" ? undefined : env.KIOSK_BROWSER;
  return browserCandidates(platform, env).find((path) => exists(path));
}

/**
 * Command-line flags for an unattended exhibit. A dedicated profile keeps the
 * kiosk separate from anyone's everyday browsing and remembers nothing else.
 */
export function kioskArgs(
  browser: string,
  url: string,
  profileDir: string,
  extra: string[] = [],
): string[] {
  const args = [
    "--kiosk", // fullscreen, no address bar, no way out without a keyboard
    `--user-data-dir=${profileDir}`,
    "--no-first-run", // no welcome pages
    "--no-default-browser-check",
    "--disable-session-crashed-bubble", // no "restore pages?" after a crash or power cut
    "--hide-crash-restore-bubble",
    "--noerrdialogs",
    "--disable-features=Translate", // no "translate this page?"
    "--autoplay-policy=no-user-gesture-required", // sound can play without a click
    "--disable-pinch", // stray touches can't zoom the game
    "--overscroll-history-navigation=0",
    // The game's console messages and page errors go to browser.log.
    "--enable-logging=stderr",
    "--log-level=0",
  ];
  if (/msedge|microsoft edge/i.test(browser)) args.push("--edge-kiosk-type=fullscreen");
  return [...args, ...extra, url];
}
