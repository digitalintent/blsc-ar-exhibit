import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LogBook } from "../src/logbook.ts";
import { Supervisor, type ChildSpec } from "../src/supervisor.ts";
import type { Presence } from "../src/watch.ts";

/** A pretend child process that the test decides when to end. */
class FakeChild extends EventEmitter {
  static nextPid = 100;
  pid: number | undefined = FakeChild.nextPid++;
  stdout = new PassThrough();
  stderr = new PassThrough();
  signals: string[] = [];
  /** If false, the child ignores SIGTERM (only SIGKILL ends it). */
  stopsPolitely = true;

  kill(signal: string): boolean {
    this.signals.push(signal);
    if (signal === "SIGKILL" || this.stopsPolitely) this.exit(null, signal);
    return true;
  }

  exit(code: number | null, signal: string | null = null): void {
    queueMicrotask(() => this.emit("exit", code, signal));
  }
}

let spawned: Record<string, FakeChild[]>;
let lines: { name: string; line: string }[];
const logs: LogBook = { write: (name, line) => lines.push({ name, line }) };

function spawn(spec: ChildSpec): ChildProcess {
  const child = new FakeChild();
  (spawned[spec.name] ??= []).push(child);
  return child as unknown as ChildProcess;
}

const spec = (name: string): ChildSpec => ({ name, command: name, args: [] });
const latest = (name: string) => spawned[name]!.at(-1)!;
const logOf = (name: string) => lines.filter((entry) => entry.name === name).map((e) => e.line);

beforeEach(() => {
  vi.useFakeTimers();
  spawned = {};
  lines = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Supervisor", () => {
  it("starts every child", async () => {
    const supervisor = new Supervisor([spec("server"), spec("vision")], { logs, spawn });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(supervisor.startCounts()).toEqual({ server: 1, vision: 1 });
    expect(logOf("supervisor")).toContain("server: Started (pid 100): server");
  });

  it("restarts only the child that crashed, after the backoff wait", async () => {
    const supervisor = new Supervisor([spec("server"), spec("vision")], { logs, spawn });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(0);
    const server = latest("server");

    latest("vision").exit(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(supervisor.startCounts()).toEqual({ server: 1, vision: 1 });
    await vi.advanceTimersByTimeAsync(1);
    expect(supervisor.startCounts()).toEqual({ server: 1, vision: 2 });
    expect(latest("server")).toBe(server);
    expect(server.signals).toEqual([]);
    expect(logOf("supervisor")).toContain("vision: Exited with code 1 after 0.0 s");
    expect(logOf("supervisor")).toContain("vision: Restarting in 1 s");
  });

  it("waits longer each time a child keeps crashing, without touching the others", async () => {
    const supervisor = new Supervisor([spec("server"), spec("vision")], { logs, spawn });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(0);
    for (const wait of [1000, 2000, 4000]) {
      latest("vision").exit(1);
      await vi.advanceTimersByTimeAsync(wait - 1);
      const before = supervisor.startCounts().vision;
      await vi.advanceTimersByTimeAsync(1);
      expect(supervisor.startCounts().vision).toBe(before! + 1);
    }
    expect(supervisor.startCounts().server).toBe(1);
  });

  it("logs a signal, and the child's output line by line into its own log", async () => {
    const supervisor = new Supervisor([spec("browser")], { logs, spawn });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(0);
    latest("browser").stdout.write("page lo");
    latest("browser").stdout.write("aded\nsecond line\n");
    latest("browser").stderr.write("oops\n");
    latest("browser").exit(null, "SIGKILL");
    await vi.advanceTimersByTimeAsync(0);
    expect(logOf("browser")).toEqual(
      expect.arrayContaining(["page loaded", "second line", "oops"]),
    );
    expect(logOf("browser")).toContain("[supervisor] Stopped by signal SIGKILL after 0.0 s");
  });

  it("survives a program that can't be started, and keeps trying", async () => {
    let attempts = 0;
    const failingSpawn = (s: ChildSpec): ChildProcess => {
      if (s.name === "vision") {
        attempts++;
        throw new Error("spawn EINVAL");
      }
      return spawn(s);
    };
    const supervisor = new Supervisor([spec("server"), spec("vision")], {
      logs,
      spawn: failingSpawn,
    });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(2999);
    expect(attempts).toBe(2); // at 0 s and 1 s; the next try is at 3 s
    await vi.advanceTimersByTimeAsync(1);
    expect(attempts).toBe(3);
    expect(logOf("supervisor")).toContain("vision: Could not start vision: spawn EINVAL");
    expect(supervisor.startCounts().server).toBe(1);
  });

  it("restarts a child whose program is missing (error event, no pid)", async () => {
    const missingSpawn = (s: ChildSpec): ChildProcess => {
      const child = spawn(s) as unknown as FakeChild;
      child.pid = undefined;
      queueMicrotask(() => child.emit("error", new Error("spawn uv ENOENT")));
      return child as unknown as ChildProcess;
    };
    const supervisor = new Supervisor([spec("vision")], { logs, spawn: missingSpawn });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(spawned.vision).toHaveLength(2);
    expect(logOf("supervisor").join("\n")).toContain("Could not run vision: spawn uv ENOENT");
  });

  it("waits for beforeStart before starting a child, and retries if it fails", async () => {
    let ready = false;
    const browser: ChildSpec = {
      ...spec("browser"),
      beforeStart: async () => {
        if (!ready) throw new Error("server not up yet");
      },
    };
    const supervisor = new Supervisor([browser], { logs, spawn });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(supervisor.startCounts().browser).toBe(0);
    ready = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(supervisor.startCounts().browser).toBe(1);
  });

  it("stops every child on shutdown and doesn't restart them", async () => {
    const supervisor = new Supervisor([spec("server"), spec("vision")], { logs, spawn });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(0);
    latest("vision").exit(1); // a restart is now pending
    await vi.advanceTimersByTimeAsync(0);

    await supervisor.stop();
    expect(latest("server").signals).toEqual(["SIGTERM"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(supervisor.startCounts()).toEqual({ server: 1, vision: 1 });
    expect(logOf("supervisor").at(-1)).toBe("Everything stopped");
  });

  it("kills a child that doesn't stop within the timeout", async () => {
    const supervisor = new Supervisor([spec("vision")], { logs, spawn, stopTimeoutMs: 5000 });
    supervisor.start();
    await vi.advanceTimersByTimeAsync(0);
    latest("vision").stopsPolitely = false;

    const stopped = supervisor.stop();
    await vi.advanceTimersByTimeAsync(5000);
    await stopped;
    expect(latest("vision").signals).toEqual(["SIGTERM", "SIGKILL"]);
  });

  it("cancels a child that is still waiting in beforeStart", async () => {
    let sawAbort = false;
    const browser: ChildSpec = {
      ...spec("browser"),
      beforeStart: (signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            sawAbort = true;
            reject(new Error("aborted"));
          });
        }),
    };
    const supervisor = new Supervisor([browser], { logs, spawn });
    supervisor.start();
    await supervisor.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sawAbort).toBe(true);
    expect(supervisor.startCounts().browser).toBe(0);
  });

  describe("a watched child", () => {
    let presence: Presence;
    const watched = (): ChildSpec => ({
      ...spec("browser"),
      watch: {
        what: "the game page",
        check: async () => presence,
        everyMs: 5_000,
        missingMs: 30_000,
        startupMs: 120_000,
      },
    });
    const run = async () => {
      const supervisor = new Supervisor([spec("server"), watched()], { logs, spawn });
      supervisor.start();
      await vi.advanceTimersByTimeAsync(0);
      return supervisor;
    };

    it("is restarted when what it should be doing goes missing, and says why", async () => {
      presence = "present";
      const supervisor = await run();
      await vi.advanceTimersByTimeAsync(600_000);
      const crashed = latest("browser");

      presence = "missing"; // the page crashed; the process carries on
      await vi.advanceTimersByTimeAsync(34_999);
      expect(crashed.signals).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(crashed.signals).toEqual(["SIGTERM"]);
      await vi.advanceTimersByTimeAsync(1_000); // it had worked for long: shortest wait
      expect(supervisor.startCounts()).toEqual({ server: 1, browser: 2 });
      expect(logOf("supervisor")).toContain(
        "browser: Restarting it: the game page has been missing for 30 s after being connected",
      );
    });

    it("waits longer each time a restart doesn't help", async () => {
      presence = "present";
      const supervisor = await run();
      await vi.advanceTimersByTimeAsync(600_000);
      presence = "missing";
      await vi.advanceTimersByTimeAsync(600_000);
      const waits = logOf("supervisor").filter((line) => line.startsWith("browser: Restarting in"));
      expect(waits.slice(0, 4).map((line) => line.replace("browser: Restarting in ", ""))).toEqual([
        "1 s",
        "2 s",
        "4 s",
        "8 s",
      ]);
      expect(supervisor.startCounts().browser).toBeLessThan(7);
    });

    it("is left alone if the check fails or can't tell", async () => {
      presence = "present";
      const supervisor = await run();
      await vi.advanceTimersByTimeAsync(5_000);
      presence = "unknown";
      await vi.advanceTimersByTimeAsync(600_000);
      expect(supervisor.startCounts().browser).toBe(1);
    });

    it("isn't checked or restarted while shutting down", async () => {
      presence = "present";
      const supervisor = await run();
      await vi.advanceTimersByTimeAsync(5_000);
      presence = "missing";
      await supervisor.stop();
      await vi.advanceTimersByTimeAsync(600_000);
      expect(supervisor.startCounts().browser).toBe(1);
      expect(latest("browser").signals).toEqual(["SIGTERM"]);
    });
  });
});
