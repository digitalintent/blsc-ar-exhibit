import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createLogBook, LineSplitter, timestamp } from "../src/logbook.ts";
import { RotatingLog } from "../src/rotating-log.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ops-logs-"));
});

const read = (name: string) => readFileSync(join(dir, name), "utf8");

describe("RotatingLog", () => {
  it("keeps writing to one file until it would pass the size limit", () => {
    const log = new RotatingLog(join(dir, "server.log"), { maxBytes: 20, maxFiles: 3 });
    log.write("0123456789");
    log.write("abcdefghij"); // exactly 20 bytes: still fits
    expect(read("server.log")).toBe("0123456789abcdefghij");
    expect(existsSync(join(dir, "server.log.1"))).toBe(false);

    log.write("X"); // would make 21
    expect(read("server.log")).toBe("X");
    expect(read("server.log.1")).toBe("0123456789abcdefghij");
  });

  it("keeps only maxFiles files, dropping the oldest", () => {
    const log = new RotatingLog(join(dir, "vision.log"), { maxBytes: 5, maxFiles: 3 });
    for (const text of ["aaaaa", "bbbbb", "ccccc", "ddddd", "eeeee"]) log.write(text);
    expect(readdirSync(dir).sort()).toEqual(["vision.log", "vision.log.1", "vision.log.2"]);
    expect([read("vision.log.2"), read("vision.log.1"), read("vision.log")]).toEqual([
      "ccccc",
      "ddddd",
      "eeeee",
    ]);
  });

  it("loses nothing at the boundary: every write lands whole, in order", () => {
    const log = new RotatingLog(join(dir, "game.log"), { maxBytes: 50, maxFiles: 10 });
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i}\n`);
    for (const line of lines) log.write(line);
    const files = readdirSync(dir)
      .map((name) => ({ name, n: Number(name.split(".log.")[1] ?? 0) }))
      .sort((a, b) => b.n - a.n);
    expect(files.length).toBeGreaterThan(1);
    expect(files.map(({ name }) => read(name)).join("")).toBe(lines.join(""));
    for (const { name } of files) {
      expect(read(name).endsWith("\n")).toBe(true); // no line split between files
      expect(Buffer.byteLength(read(name))).toBeLessThanOrEqual(50);
    }
  });

  it("writes a single entry bigger than the limit to a file of its own", () => {
    const log = new RotatingLog(join(dir, "big.log"), { maxBytes: 4, maxFiles: 2 });
    log.write("ab");
    log.write("too long for one file");
    expect(read("big.log")).toBe("too long for one file");
    expect(read("big.log.1")).toBe("ab");
  });

  it("carries on from the size of an existing file after a restart", () => {
    writeFileSync(join(dir, "server.log"), "12345678");
    const log = new RotatingLog(join(dir, "server.log"), { maxBytes: 10, maxFiles: 2 });
    log.write("abc");
    expect(read("server.log")).toBe("abc");
    expect(read("server.log.1")).toBe("12345678");
  });

  it("with maxFiles 1, starts the file again", () => {
    const log = new RotatingLog(join(dir, "one.log"), { maxBytes: 3, maxFiles: 1 });
    log.write("abc");
    log.write("def");
    expect(readdirSync(dir)).toEqual(["one.log"]);
    expect(read("one.log")).toBe("def");
  });
});

describe("createLogBook", () => {
  it("writes one timestamped file per name, creating the folder", () => {
    const logDir = join(dir, "nested", "logs");
    const logs = createLogBook(logDir);
    logs.write("server", "listening");
    logs.write("vision", "connected");
    expect(readdirSync(logDir).sort()).toEqual(["server.log", "vision.log"]);
    expect(readFileSync(join(logDir, "server.log"), "utf8")).toMatch(
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z listening\n$/,
    );
  });

  it("stamps lines in UTC with milliseconds", () => {
    expect(timestamp(new Date(Date.UTC(2026, 11, 10, 9, 5, 7, 42)))).toBe(
      "2026-12-10T09:05:07.042Z",
    );
  });
});

describe("LineSplitter", () => {
  it("joins lines split across chunks and handles Windows line endings", () => {
    const lines = new LineSplitter();
    expect(lines.push("hel")).toEqual([]);
    expect(lines.push("lo\r\nwor")).toEqual(["hello"]);
    expect(lines.push("ld\nnext\n")).toEqual(["world", "next"]);
    expect(lines.flush()).toEqual([]);
  });

  it("gives back an unfinished last line when the stream ends", () => {
    const lines = new LineSplitter();
    lines.push("Traceback ... no newline");
    expect(lines.flush()).toEqual(["Traceback ... no newline"]);
  });
});
