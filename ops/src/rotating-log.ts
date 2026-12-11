/**
 * A text log file that never grows without limit (SPEC.md R-5).
 *
 * When `server.log` would go over `maxBytes`, it is renamed to `server.log.1`,
 * the old `.1` becomes `.2` and so on, and the oldest is deleted. With the
 * defaults (5 MB, 5 files) each component keeps at most 25 MB of history.
 *
 * Each write lands whole in one file, so nothing is lost or split at the
 * boundary. Writing never throws: if the disk is full or a file is locked,
 * the text goes to the console instead, because a logging problem must never
 * stop the exhibit.
 */
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";

export interface RotatingLogOptions {
  /** Size at which the file is rotated. */
  maxBytes?: number;
  /** Files kept, counting the current one (server.log, server.log.1, ...). */
  maxFiles?: number;
}

export class RotatingLog {
  readonly path: string;
  private readonly maxBytes: number;
  private readonly maxFiles: number;
  private size = 0;

  constructor(path: string, options: RotatingLogOptions = {}) {
    this.path = path;
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
    this.maxFiles = Math.max(1, options.maxFiles ?? 5);
    try {
      mkdirSync(dirname(path), { recursive: true });
      if (existsSync(path)) this.size = statSync(path).size;
    } catch (error) {
      console.error(`Can't prepare log file ${path}: ${String(error)}`);
    }
  }

  write(text: string): void {
    const bytes = Buffer.byteLength(text);
    try {
      if (this.size > 0 && this.size + bytes > this.maxBytes) this.rotate();
      appendFileSync(this.path, text);
      this.size += bytes;
    } catch (error) {
      console.error(`Can't write log file ${this.path}: ${String(error)}`);
      console.error(text.trimEnd());
    }
  }

  /** Shift every file along by one: .3 → .4, .2 → .3, .1 → .2, current → .1. */
  private rotate(): void {
    this.size = 0;
    if (this.maxFiles === 1) {
      rmSync(this.path, { force: true });
      return;
    }
    for (let i = this.maxFiles - 1; i >= 1; i--) {
      const from = i === 1 ? this.path : `${this.path}.${i - 1}`;
      // Renaming over an existing file replaces it, which drops the oldest.
      if (existsSync(from)) renameSync(from, `${this.path}.${i}`);
    }
  }
}
