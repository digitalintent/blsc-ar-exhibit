import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Corners } from "@blsc/contract";
import { ConfigStore } from "../src/store.ts";

const CORNERS: Corners = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.9, 0.9],
  [0.1, 0.9],
];
const tempFile = () => join(mkdtempSync(join(tmpdir(), "store-")), "nested", "config.json");

describe("ConfigStore", () => {
  it("starts empty when there is no file yet", () => {
    expect(new ConfigStore(tempFile()).get()).toEqual({});
  });

  it("keeps calibration across restarts (SPEC.md S-3)", () => {
    const path = tempFile();
    new ConfigStore(path).setCalibration(CORNERS);
    expect(new ConfigStore(path).get().calibration).toEqual(CORNERS);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ calibration: CORNERS });
  });

  it("starts empty instead of crashing when the file is corrupt", () => {
    const path = tempFile();
    new ConfigStore(path).setCalibration(CORNERS);
    writeFileSync(path, "{ half a file");
    expect(new ConfigStore(path).get()).toEqual({});
  });

  it("uses default settings until staff change them", () => {
    expect(new ConfigStore(tempFile()).settings()).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps changed settings across restarts, and only stores what changed", () => {
    const path = tempFile();
    new ConfigStore(path).updateSettings({ attract_after_seconds: 60 });
    new ConfigStore(path).updateSettings({ live_image: "hidden" });

    const reloaded = new ConfigStore(path);
    expect(reloaded.settings()).toEqual({
      ...DEFAULT_SETTINGS,
      attract_after_seconds: 60,
      live_image: "hidden",
    });
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
      settings: { attract_after_seconds: 60, live_image: "hidden" },
    });
  });

  it("falls back to the default for a stored setting that is no longer valid", () => {
    const path = tempFile();
    new ConfigStore(path).updateSettings({ attract_after_seconds: 60 });
    const stored = JSON.parse(readFileSync(path, "utf8")) as { settings: Record<string, unknown> };
    stored.settings.live_image = "sepia";
    writeFileSync(path, JSON.stringify(stored));

    const logs: string[] = [];
    const reloaded = new ConfigStore(path, (text) => logs.push(text));
    expect(reloaded.settings()).toEqual({ ...DEFAULT_SETTINGS, attract_after_seconds: 60 });
    expect(logs).toEqual(["Ignoring invalid stored setting live_image, using the default instead"]);
  });
});
