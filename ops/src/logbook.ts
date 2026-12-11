/**
 * One rotating log file per component, in LOG_DIR: `server.log`,
 * `vision.log`, `browser.log` and `supervisor.log` (SPEC.md R-5).
 *
 * Every line gets a timestamp, so a crash can be matched up across files
 * afterwards. Logs are text only: children's output is decoded as UTF-8 text
 * and nothing else is ever written (PR-2).
 */
import { join } from "node:path";
import { RotatingLog, type RotatingLogOptions } from "./rotating-log.ts";

export interface LogBook {
  /** Add one line to `<name>.log`, and print it too unless `echo` is false. */
  write(name: string, line: string, echo?: boolean): void;
}

export interface LogBookOptions extends RotatingLogOptions {
  /** Also print each line to the console, prefixed with the log's name. */
  echo?: boolean;
}

export function createLogBook(logDir: string, options: LogBookOptions = {}): LogBook {
  const files = new Map<string, RotatingLog>();
  return {
    write(name, line, echo = true) {
      let file = files.get(name);
      if (!file) {
        file = new RotatingLog(join(logDir, `${name}.log`), options);
        files.set(name, file);
      }
      file.write(`${timestamp(new Date())} ${line}\n`);
      if (options.echo && echo) console.log(`[${name}] ${line}`);
    },
  };
}

/**
 * UTC, like "2026-12-10T21:03:07.123Z". Not local time: Node's built-in time
 * zone data can lag behind changes such as BC's move to permanent daylight
 * time, which made local times an hour off in testing. UTC is never wrong.
 */
export function timestamp(date: Date): string {
  return date.toISOString();
}

/**
 * Turns chunks of output into whole lines. A chunk can end halfway through a
 * line, so the unfinished part is kept until the rest arrives.
 */
export class LineSplitter {
  private pending = "";

  /** Add a chunk and get back the lines it completed. */
  push(chunk: string): string[] {
    const lines = (this.pending + chunk).split(/\r?\n/);
    this.pending = lines.pop() ?? "";
    return lines;
  }

  /** The unfinished last line, if any, for when the stream ends. */
  flush(): string[] {
    const rest = this.pending;
    this.pending = "";
    return rest ? [rest] : [];
  }
}
