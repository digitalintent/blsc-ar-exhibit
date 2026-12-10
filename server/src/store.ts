/**
 * Configuration and calibration stored on disk, so they survive restarts
 * (SPEC.md S-3). One small JSON file. Never holds images (SPEC.md PR-2).
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Corners } from "@blsc/contract";

export interface StoredConfig {
  /** Accepted calibration corners, or undefined if never calibrated. */
  calibration?: Corners;
}

export class ConfigStore {
  private readonly path: string;
  private config: StoredConfig;

  constructor(path: string) {
    this.path = path;
    this.config = this.load();
  }

  get(): StoredConfig {
    return this.config;
  }

  setCalibration(corners: Corners): void {
    this.config = { ...this.config, calibration: corners };
    this.save();
  }

  private load(): StoredConfig {
    try {
      return JSON.parse(readFileSync(this.path, "utf8")) as StoredConfig;
    } catch (error) {
      // A missing file is normal on first run. A corrupt one must not stop the
      // exhibit from starting: log it and start fresh.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.error(`Could not read ${this.path}, starting with empty config:`, error);
      }
      return {};
    }
  }

  private save(): void {
    // Write to a temporary file, then rename. A crash or power cut mid-write
    // leaves the old file intact instead of a half-written one.
    mkdirSync(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.config, null, 2));
    renameSync(temporary, this.path);
  }
}
