import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { controlPath, requestClose, takeControl } from "../src/control.ts";

const newDataDir = () => mkdtempSync(join(tmpdir(), "ops-control-"));

describe("the control channel", () => {
  it("lets only one exhibit run per data folder", async () => {
    const dataDir = newDataDir();
    expect(await takeControl(dataDir, () => {})).toBe(true);
    expect(await takeControl(dataDir, () => {})).toBe(false);
    expect(await takeControl(newDataDir(), () => {})).toBe(true);
  });

  it("passes on a request to close, and says if the exhibit doesn't", async () => {
    const dataDir = newDataDir();
    let asked = 0;
    await takeControl(dataDir, () => asked++);
    expect(await requestClose(dataDir, 300)).toBe("no answer");
    expect(asked).toBe(1);
  });

  it("says when nothing is running", async () => {
    expect(await requestClose(newDataDir())).toBe("not running");
  });

  it.skipIf(process.platform === "win32")("replaces a socket file left by a crash", async () => {
    const dataDir = newDataDir();
    writeFileSync(controlPath(dataDir), "");
    expect(await takeControl(dataDir, () => {})).toBe(true);
  });

  it("uses a named pipe on Windows, whatever the case of the path", () => {
    const pipe = controlPath("C:\\Data", "win32");
    expect(pipe).toMatch(/^\\\\\.\\pipe\\blsc-exhibit-[0-9a-f]{16}$/);
    expect(controlPath("c:\\data", "win32")).toBe(pipe);
  });
});
