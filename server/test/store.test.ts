import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Corners } from "@blsc/contract";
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
});
