/**
 * Closes a kiosk browser left over from an earlier run (SPEC.md R-2).
 *
 * A browser allows one running copy per profile. If one is still open on ours,
 * a new one hands over to it and exits at once, which looks like a crash, so
 * the supervisor would open it again and again. Only browsers using the kiosk's
 * own profile are closed, never anyone's everyday browser.
 */
import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const LIST_TIMEOUT_MS = 10_000;
const EXIT_TIMEOUT_MS = 5_000;

export interface RunningProcess {
  pid: number;
  commandLine: string;
}

/** The processes started with this browser profile, and not one with a longer name. */
export function usingProfile(
  processes: RunningProcess[],
  profileDir: string,
  platform: NodeJS.Platform = process.platform,
): RunningProcess[] {
  // Browsers quote a path with spaces in different places, so ignore quotes.
  // Windows ignores case, and takes either slash.
  const plain = (text: string) => {
    const unquoted = text.replaceAll('"', "");
    return platform === "win32" ? unquoted.toLowerCase().replaceAll("/", "\\") : unquoted;
  };
  const flag = plain(`--user-data-dir=${profileDir} `);
  return processes.filter(({ commandLine }) => `${plain(commandLine)} `.includes(flag));
}

/** Close every browser on this profile. Never throws: the exhibit must start and stop anyway. */
export async function closeLeftoverBrowser(
  profileDir: string,
  note: (text: string) => void,
): Promise<void> {
  try {
    const leftover = usingProfile(await listProcesses(), profileDir);
    if (leftover.length === 0) return;
    note("Closing a browser left open on the arcade's profile");
    for (const { pid } of leftover) kill(pid);

    const deadline = Date.now() + EXIT_TIMEOUT_MS;
    while (leftover.some(({ pid }) => isRunning(pid))) {
      if (Date.now() > deadline) {
        note("The leftover browser won't close. Restart the computer");
        return;
      }
      await sleep(50);
    }
  } catch (error) {
    note(`Could not look for a leftover browser: ${String(error)}`);
  }
}

async function listProcesses(): Promise<RunningProcess[]> {
  const options = { timeout: LIST_TIMEOUT_MS, maxBuffer: 50_000_000, windowsHide: true };
  if (process.platform === "win32") {
    const script =
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; " +
      "Get-CimInstance Win32_Process -Property ProcessId, CommandLine | " +
      'Where-Object CommandLine | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }';
    const args = ["-NoProfile", "-NonInteractive", "-Command", script];
    return parseList((await run("powershell.exe", args, options)).stdout);
  }
  return parseList((await run("ps", ["-axww", "-o", "pid=,command="], options)).stdout);
}

/** One process per line: its id, then its command line. */
function parseList(text: string): RunningProcess[] {
  return [...text.matchAll(/^\s*(\d+) (.+?)\r?$/gm)].map(([, pid, commandLine]) => ({
    pid: Number(pid),
    commandLine: commandLine!,
  }));
}

function kill(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Already gone: closing a browser also ends its helpers. Or not ours to
    // close, which the wait above reports.
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM"; // there, but not ours
  }
}
