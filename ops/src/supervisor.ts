/**
 * Keeps the exhibit's components running (SPEC.md R-2, R-5).
 *
 * Each component (server, vision, kiosk browser) is a separate child process.
 * When one stops, for any reason, only that one is started again, after a
 * wait that grows if it keeps failing (see backoff.ts). Every start, exit and
 * restart is logged, and each child's output goes to its own log.
 *
 * Nothing a child does can crash the supervisor: a program that can't be
 * found, exits straight away or prints garbage is logged and retried.
 */
import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";
import { Backoff, DEFAULT_BACKOFF, type BackoffOptions } from "./backoff.ts";
import { LineSplitter, type LogBook } from "./logbook.ts";

export interface ChildSpec {
  /** Short name, also the log file name: "server" → server.log. */
  name: string;
  command: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  /** Runs before every start, e.g. waiting for the server before opening the browser. */
  beforeStart?: (signal: AbortSignal) => Promise<void>;
}

export type SpawnFunction = (spec: ChildSpec) => ChildProcess;

export interface SupervisorOptions {
  logs: LogBook;
  spawn?: SpawnFunction;
  backoff?: BackoffOptions;
  /** How long a child gets to stop politely before it is killed. */
  stopTimeoutMs?: number;
}

/** What the supervisor knows about one child. */
interface Child {
  spec: ChildSpec;
  backoff: Backoff;
  process?: ChildProcess;
  startedAt: number;
  restartTimer?: ReturnType<typeof setTimeout>;
  /** Resolves when the running process has exited. */
  exited?: Promise<void>;
  starts: number;
}

/** Starts a child with its output piped back to us, without a shell. */
export const defaultSpawn: SpawnFunction = (spec) =>
  nodeSpawn(spec.command, spec.args, {
    cwd: spec.cwd,
    env: spec.env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

export class Supervisor {
  private readonly children: Child[];
  private readonly logs: LogBook;
  private readonly spawn: SpawnFunction;
  private readonly stopTimeoutMs: number;
  private readonly stopping = new AbortController();

  constructor(specs: ChildSpec[], options: SupervisorOptions) {
    this.logs = options.logs;
    this.spawn = options.spawn ?? defaultSpawn;
    this.stopTimeoutMs = options.stopTimeoutMs ?? 5_000;
    this.children = specs.map((spec) => ({
      spec,
      backoff: new Backoff(options.backoff ?? DEFAULT_BACKOFF),
      startedAt: 0,
      starts: 0,
    }));
  }

  start(): void {
    for (const child of this.children) void this.launch(child);
  }

  /** How many times each child has been started, for tests and the shutdown log. */
  startCounts(): Record<string, number> {
    return Object.fromEntries(this.children.map((child) => [child.spec.name, child.starts]));
  }

  /** Stop every child and don't restart them. Resolves once they have all exited. */
  async stop(): Promise<void> {
    if (this.stopping.signal.aborted) return;
    this.stopping.abort();
    this.event("supervisor", "Stopping everything");
    await Promise.all(this.children.map((child) => this.stopChild(child)));
    this.event("supervisor", "Everything stopped");
  }

  private async launch(child: Child): Promise<void> {
    const { spec } = child;
    if (this.stopping.signal.aborted) return;
    try {
      await spec.beforeStart?.(this.stopping.signal);
    } catch (error) {
      if (this.stopping.signal.aborted) return;
      this.childEvent(child, `Not ready to start: ${describe(error)}`);
      this.scheduleRestart(child, 0);
      return;
    }
    if (this.stopping.signal.aborted) return;

    let childProcess: ChildProcess;
    try {
      childProcess = this.spawn(spec);
    } catch (error) {
      this.childEvent(child, `Could not start ${spec.command}: ${describe(error)}`);
      this.scheduleRestart(child, 0);
      return;
    }
    child.process = childProcess;
    child.startedAt = Date.now();
    child.starts += 1;
    this.childEvent(child, `Started (pid ${childProcess.pid ?? "unknown"}): ${spec.command}`);
    this.captureOutput(child, childProcess);

    let finish: () => void = () => {};
    child.exited = new Promise((resolve) => (finish = resolve));
    let ended = false;
    const onEnd = (how: string) => {
      if (ended) return;
      ended = true;
      child.process = undefined;
      const uptimeMs = Date.now() - child.startedAt;
      this.childEvent(child, `${how} after ${(uptimeMs / 1000).toFixed(1)} s`);
      finish();
      if (!this.stopping.signal.aborted) this.scheduleRestart(child, uptimeMs);
    };
    childProcess.on("exit", (code, signal) => {
      onEnd(signal ? `Stopped by signal ${signal}` : `Exited with code ${code}`);
    });
    childProcess.on("error", (error) => {
      // "error" also fires if kill() fails while the process keeps running.
      // Only a process that never got a pid has really ended.
      if (childProcess.pid === undefined) onEnd(`Could not run ${spec.command}: ${error.message}`);
      else this.childEvent(child, `Error: ${error.message}`);
    });
  }

  private scheduleRestart(child: Child, uptimeMs: number): void {
    const delay = child.backoff.delayAfter(uptimeMs);
    this.childEvent(child, `Restarting in ${delay / 1000} s`);
    child.restartTimer = setTimeout(() => void this.launch(child), delay);
  }

  private async stopChild(child: Child): Promise<void> {
    clearTimeout(child.restartTimer);
    const childProcess = child.process;
    if (!childProcess || !child.exited) return;
    this.childEvent(child, "Asking it to stop");
    childProcess.kill("SIGTERM");
    const timeout = new Promise<"timeout">((resolve) =>
      setTimeout(() => resolve("timeout"), this.stopTimeoutMs),
    );
    if ((await Promise.race([child.exited, timeout])) === "timeout") {
      this.childEvent(child, `Still running after ${this.stopTimeoutMs / 1000} s, killing it`);
      childProcess.kill("SIGKILL");
      await child.exited;
    }
  }

  /** Copy the child's stdout and stderr, line by line, into its log. */
  private captureOutput(child: Child, childProcess: ChildProcess): void {
    for (const stream of [childProcess.stdout, childProcess.stderr]) {
      if (!stream) continue;
      const lines = new LineSplitter();
      stream.setEncoding("utf8");
      stream.on("data", (chunk: string) => {
        for (const line of lines.push(chunk)) this.logs.write(child.spec.name, line);
      });
      stream.on("end", () => {
        for (const line of lines.flush()) this.logs.write(child.spec.name, line);
      });
      stream.on("error", () => {}); // a broken pipe is not our problem
    }
  }

  /** Log a supervisor event in both supervisor.log and the child's own log. */
  private childEvent(child: Child, text: string): void {
    this.event("supervisor", `${child.spec.name}: ${text}`);
    this.logs.write(child.spec.name, `[supervisor] ${text}`, false);
  }

  private event(name: string, text: string): void {
    this.logs.write(name, text);
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
