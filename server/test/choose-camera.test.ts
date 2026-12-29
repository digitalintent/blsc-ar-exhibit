import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readCamera } from "../src/choose-camera.ts";
import { ConfigStore } from "../src/store.ts";

// What `python -m vision --save-camera-list` writes on Windows.
const LIST = '\uFEFF0\tIntegrated Webcam\r\n2\tCaméra "HD"\r\n';

describe("choosing a camera in the installer (SPEC.md P-13)", () => {
  it("reads one line of vision's list", () => {
    expect(readCamera(LIST, 0)).toEqual({ index: 0, name: "Integrated Webcam" });
    expect(readCamera(LIST, 1)).toEqual({ index: 2, name: 'Caméra "HD"' });
  });

  it("refuses a line that isn't a camera", () => {
    for (const line of [2, 9, -1, NaN]) expect(() => readCamera(LIST, line)).toThrow("No camera");
    expect(() => readCamera("Webcam", 0)).toThrow("No camera");
  });

  it("saves the setting and leaves the others alone", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "choose-camera-"));
    const list = join(dataDir, "cameras.txt");
    writeFileSync(list, LIST);
    new ConfigStore(join(dataDir, "config.json")).updateSettings({ volume: 40 });
    const script = fileURLToPath(new URL("../src/choose-camera.ts", import.meta.url));
    execFileSync(process.execPath, [script, dataDir, list, "1"]);
    const settings = new ConfigStore(join(dataDir, "config.json")).settings();
    expect(settings).toMatchObject({ camera: { index: 2, name: 'Caméra "HD"' }, volume: 40 });
  });
});
