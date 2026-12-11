// Runs `pnpm exhibit --no-browser` for real, with simulated vision, and
// stops it with SIGTERM like systemd or launchd would.
//
// Skipped on Windows: there, a signal sent from another process ends Node at
// once without running its handlers, so a clean stop can't be tested this way
// (Ctrl+C in the console window does run them).
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));

function readLog(path: string): string {
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

async function waitUntil(condition: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe.skipIf(process.platform === "win32")("pnpm exhibit", () => {
  it("starts the server and vision, logs them, and stops cleanly on SIGTERM", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "ops-exhibit-"));
    const logDir = join(dataDir, "logs");
    const port = String(20_000 + Math.floor(Math.random() * 20_000));
    const exhibit = spawn(process.execPath, [MAIN, "--no-browser"], {
      env: { ...process.env, DATA_DIR: dataDir, PORT: port, VISION_ARGS: "--source simulated" },
      stdio: "ignore",
    });
    const exited = new Promise<number | null>((resolve) => exhibit.on("exit", resolve));
    try {
      await waitUntil(
        () => readLog(join(logDir, "server.log")).includes("vision connected"),
        30_000,
      );
    } finally {
      exhibit.kill("SIGTERM");
    }
    expect(await exited).toBe(0);

    const supervisorLog = readLog(join(logDir, "supervisor.log"));
    expect(supervisorLog).toContain("Not opening a browser");
    expect(supervisorLog).toMatch(/server: Started \(pid \d+\)/);
    expect(supervisorLog).toMatch(/vision: Started \(pid \d+\)/);
    expect(supervisorLog).toContain("Got SIGTERM, shutting down");
    expect(supervisorLog).toContain("Everything stopped");
    expect(readLog(join(logDir, "server.log"))).toContain("Server listening");
  }, 45_000);
});
