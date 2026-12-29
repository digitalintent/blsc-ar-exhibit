/**
 * Configuration, settings and calibration stored on disk, so they survive
 * restarts (SPEC.md S-3). One small JSON file. Never holds images (SPEC.md PR-2).
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  DEFAULT_SETTINGS,
  createMessage,
  validateMessage,
  type Corners,
  type ExhibitSettings,
  type ExhibitSettingsChange,
} from "@blsc/contract";

export interface StoredConfig {
  /** Accepted calibration corners, or undefined if never calibrated. */
  calibration?: Corners;
  /** Settings staff have changed. Anything missing uses DEFAULT_SETTINGS. */
  settings?: Partial<ExhibitSettings>;
}

export class ConfigStore {
  private readonly path: string;
  private readonly log: (text: string) => void;
  private config: StoredConfig;

  constructor(path: string, log: (text: string) => void = console.error) {
    this.path = path;
    this.log = log;
    this.config = this.load();
  }

  get(): StoredConfig {
    return this.config;
  }

  setCalibration(corners: Corners): void {
    this.config = { ...this.config, calibration: corners };
    this.save();
  }

  /** Every setting: what staff have changed, and defaults for the rest. */
  settings(): ExhibitSettings {
    return { ...DEFAULT_SETTINGS, ...this.config.settings };
  }

  /**
   * Apply a change from the panel and save it. Returns the new settings.
   * The change has already been validated as a contract message, so each
   * setting in it is complete and in range.
   *
   * Throws if the file can't be written. The change still counts until the
   * server restarts. The same goes for `setCalibration`.
   */
  updateSettings(change: ExhibitSettingsChange): ExhibitSettings {
    this.config = { ...this.config, settings: { ...this.config.settings, ...change } };
    this.save();
    return this.settings();
  }

  private load(): StoredConfig {
    let stored: StoredConfig;
    try {
      stored = JSON.parse(readFileSync(this.path, "utf8")) as StoredConfig;
    } catch (error) {
      // A missing file is normal on first run. A corrupt one must not stop the
      // exhibit from starting: log it and start fresh.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.log(`Could not read ${this.path}, starting with empty config: ${String(error)}`);
      }
      return {};
    }
    if (stored.settings) stored.settings = this.keepValidSettings(stored.settings);
    return stored;
  }

  /**
   * Drop any stored setting that is no longer valid (for example after a
   * hand edit, or a contract change), so one bad value can't stop the exhibit
   * starting. That setting goes back to its default.
   */
  private keepValidSettings(stored: Partial<ExhibitSettings>): Partial<ExhibitSettings> {
    const kept: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(stored)) {
      const candidate = { ...DEFAULT_SETTINGS, [key]: value };
      if (validateMessage(createMessage("settings", { settings: candidate })).ok) {
        kept[key] = value;
      } else {
        this.log(`Ignoring invalid stored setting ${key}, using the default instead`);
      }
    }
    return kept as Partial<ExhibitSettings>;
  }

  private save(): void {
    // Write to a temporary file, then rename. A crash or power cut mid-write
    // leaves the old file intact instead of a half-written one.
    mkdirSync(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.config, null, 2));
    try {
      renameSync(temporary, this.path);
    } catch {
      // On Windows a file can't be replaced while another program, such as a
      // virus scanner, is reading it. Writing into it usually still works.
      writeFileSync(this.path, readFileSync(temporary));
    }
  }
}
