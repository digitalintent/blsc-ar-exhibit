/**
 * The supervisor's front door: a small private channel on this computer.
 *
 * It does two jobs:
 *
 *   1. Only one exhibit runs at a time. The first supervisor holds the
 *      channel; a second one (someone double-clicked the shortcut twice) finds
 *      it taken and leaves.
 *   2. `close.ts` uses it to ask the exhibit to close, which works even if
 *      the server or the panel doesn't.
 *
 * It's a named pipe on Windows and a socket file elsewhere, so nothing on the
 * network, and no web page, can reach it. The system frees it if we crash.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { connect, createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";

const CLOSE = "close";

/** Each data folder has its own channel, so tests don't meet the real exhibit. */
export function controlPath(dataDir: string, platform: NodeJS.Platform = process.platform): string {
  if (platform !== "win32") return join(dataDir, "exhibit.sock");
  const id = createHash("sha256").update(dataDir.toLowerCase()).digest("hex").slice(0, 16);
  return `\\\\.\\pipe\\blsc-exhibit-${id}`;
}

/**
 * Take the channel. Returns false if another exhibit has it. `onClose` runs
 * when something asks the exhibit to close.
 */
export async function takeControl(dataDir: string, onClose: () => void): Promise<boolean> {
  mkdirSync(dataDir, { recursive: true });
  const path = controlPath(dataDir);
  if (await listen(path, onClose)) return true;
  if (await reach(path)) return false;
  // A socket file left by a crash (never on Windows): nobody answers, so replace it.
  if (process.platform !== "win32") rmSync(path, { force: true });
  return listen(path, onClose);
}

export type CloseResult = "closed" | "not running" | "no answer";

/** Ask the running exhibit to close, and wait until it has. */
export async function requestClose(dataDir: string, timeoutMs = 20_000): Promise<CloseResult> {
  const socket = await reach(controlPath(dataDir));
  if (!socket) return "not running";
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve("no answer");
      socket.destroy();
    }, timeoutMs);
    // The exhibit never hangs up while it runs, so this means it has gone.
    socket.on("close", () => {
      clearTimeout(timer);
      resolve("closed");
    });
    socket.resume();
    socket.write(CLOSE);
  });
}

function listen(path: string, onClose: () => void): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server: Server = createServer((socket) => {
      socket.setEncoding("utf8");
      socket.on("error", () => {}); // the other side went away
      socket.on("data", (text) => {
        if (String(text).trim() === CLOSE) onClose();
      });
    });
    server.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE" || error.code === "EACCES") resolve(false);
      else reject(error);
    });
    server.listen(path, () => {
      server.unref(); // the channel alone shouldn't keep the supervisor running
      resolve(true);
    });
  });
}

/** Connect to a running exhibit, or undefined if there is none. */
function reach(path: string): Promise<Socket | undefined> {
  return new Promise((resolve) => {
    const socket = connect(path);
    socket.on("connect", () => resolve(socket));
    socket.on("error", () => resolve(undefined));
  });
}
