// Runs the supervisor with real child processes: tiny Node scripts that
// crash or keep running. Checks restarts and log files end to end.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLogBook } from "../src/logbook.ts";
import { Supervisor, type ChildSpec } from "../src/supervisor.ts";

const fixture = (name: string) => fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));
const node = (name: string, script: string): ChildSpec => ({
  name,
  command: process.execPath,
  args: [fixture(script)],
});

async function waitUntil(condition: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe("Supervisor with real processes", () => {
  it("restarts a crashing child, leaves the steady one alone, and logs both", async () => {
    const logDir = mkdtempSync(join(tmpdir(), "ops-supervisor-"));
    const supervisor = new Supervisor(
      [node("crasher", "crash-soon.mjs"), node("steady", "run-forever.mjs")],
      {
        logs: createLogBook(logDir),
        backoff: { initialMs: 50, maxMs: 200, stableMs: 60_000 },
        stopTimeoutMs: 3000,
      },
    );
    supervisor.start();
    try {
      await waitUntil(() => (supervisor.startCounts().crasher ?? 0) >= 3);
      expect(supervisor.startCounts().steady).toBe(1);
    } finally {
      await supervisor.stop();
    }

    const crasherLog = readFileSync(join(logDir, "crasher.log"), "utf8");
    expect(crasherLog).toContain("fake crasher says hello");
    expect(crasherLog).toContain("fake crasher about to fail");
    expect(crasherLog).toContain("[supervisor] Exited with code 1");
    expect(readFileSync(join(logDir, "steady.log"), "utf8")).toContain("steady child is running");

    const supervisorLog = readFileSync(join(logDir, "supervisor.log"), "utf8");
    expect(supervisorLog).toMatch(/crasher: Started \(pid \d+\)/);
    expect(supervisorLog).toContain("crasher: Restarting in 0.1 s");
    expect(supervisorLog).toContain("steady: Asking it to stop");
    expect(supervisorLog).toContain("Everything stopped");
  }, 20_000);
});
