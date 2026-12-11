/**
 * Which mode is running, and switching between them (`set_mode` and
 * `reset_mode` from the operator panel, SPEC.md P-2).
 *
 * This only decides. Actually starting and stopping Phaser scenes is done by
 * the `SceneControl` it's given, so the decisions can be tested without
 * Phaser.
 */
import type { ModeInfo } from "./api.ts";
import { DEFAULT_MODE } from "./registry.ts";

/** Starts and stops mode scenes. */
export interface SceneControl {
  /** Start the mode's scene, or restart it from scratch if it's running. */
  start(id: string): void;
  stop(id: string): void;
}

export class ModeSwitcher {
  readonly modes: readonly ModeInfo[];
  private readonly scenes: SceneControl;
  private readonly defaultId: string;
  private currentId: string | null = null;

  constructor(modes: readonly ModeInfo[], scenes: SceneControl, defaultId = DEFAULT_MODE) {
    this.modes = modes;
    this.scenes = scenes;
    // If the default mode is missing, fall back to the first one there is.
    this.defaultId = this.has(defaultId) ? defaultId : (modes[0]?.id ?? defaultId);
  }

  /** The running mode's id, or null before `start()` or if there are no modes. */
  get current(): string | null {
    return this.currentId;
  }

  /** Start the default mode. */
  start(): void {
    if (!this.has(this.defaultId)) {
      console.warn("There are no modes to run.");
      return;
    }
    this.switchTo(this.defaultId);
  }

  /**
   * Switch to another mode. An unknown id is logged and ignored, leaving the
   * current mode running. Asking for the mode that's already running does
   * nothing (use `reset` to restart it). Returns true if the mode changed.
   */
  switchTo(id: string): boolean {
    if (!this.has(id)) {
      console.warn(`Ignoring request for unknown mode "${id}".`);
      return false;
    }
    if (id === this.currentId) return false;
    if (this.currentId) this.scenes.stop(this.currentId);
    this.currentId = id;
    this.scenes.start(id);
    return true;
  }

  /** Restart the current mode from scratch. */
  reset(): void {
    if (this.currentId) this.scenes.start(this.currentId);
  }

  private has(id: string): boolean {
    return this.modes.some((mode) => mode.id === id);
  }
}
