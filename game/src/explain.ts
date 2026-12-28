/**
 * The camera view (SPEC.md G-9): what it shows, without Phaser, so it
 * can be tested. `ExplainScene.ts` draws it.
 *
 * Staff switch it on and off from the panel (`set_explain_view`). While it's
 * on, vision sends a small picture a few times a second (`explain_frame`):
 * what the active detector sees, with the live image setting (PR-4) already
 * applied. We show that picture in a corner of the screen with the people
 * the game was told about (the `detections`) drawn over it, so visitors can
 * see that the players in the game come from what the computer found.
 *
 * PRIVACY (SPEC.md PR-2, AGENTS.md)
 *
 * Only the latest picture is kept, in memory, and only while the view is on.
 * It is never logged, stored or sent anywhere. Turning the view off forgets
 * it at once.
 */
import type { Corners, Detections, ExhibitSettings, ExplainFrame, FrameSize } from "@blsc/contract";
import { DEFAULT_SETTINGS } from "@blsc/contract";
import { captionFor } from "./explainCaptions.ts";
import { STALE_AFTER_SECONDS } from "./floor.ts";

/** A picture counts as stopped after this many missed pictures... */
const MISSED_PICTURES_BEFORE_STALE = 3;
/** ...but never sooner than this, in seconds. */
const MIN_STALE_SECONDS = 2;

/** Assumed picture shape before anything has arrived (vision's simulated source). */
export const DEFAULT_FRAME: FrameSize = [320, 180];

/** The latest picture from vision. */
export interface ExplainPicture {
  /** Counts up with every picture, so the scene knows when to decode a new one. */
  version: number;
  detector: string;
  size: FrameSize;
  /** The JPEG, base64. */
  image: string;
  receivedAt: number;
}

/**
 * What to draw:
 *   - "off": nothing,
 *   - "waiting": no picture yet since the view was switched on,
 *   - "stale": pictures have stopped arriving,
 *   - "showing": a recent picture.
 */
export type ExplainState = "off" | "waiting" | "stale" | "showing";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A point in the image as a fraction of its width and height (0 to 1). */
export interface ImagePoint {
  x: number;
  y: number;
}

export class ExplainView {
  /** True while staff have the view switched on. */
  enabled = false;
  /** True while a mode that draws with the pictures is being played, such as how it works. */
  wanted = false;
  /** The latest picture, or null. Only kept while the view is on or a mode wants it. */
  picture: ExplainPicture | null = null;

  /** How staff let the camera picture appear (PR-4). Vision has already applied it. */
  liveImage: ExhibitSettings["live_image"] = DEFAULT_SETTINGS.live_image;

  private pictureCount = 0;
  private explainRate: number = DEFAULT_SETTINGS.explain_rate;
  private latestDetections: Detections | null = null;
  private detectionsAt = -Infinity;

  /** Switch the view on or off (`set_explain_view`). */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    // Forget the picture either way: when turning off for privacy, and when
    // turning on so an old picture from last time is never shown.
    this.picture = null;
  }

  /** A mode starts or stops needing the pictures. Reported in status, so vision sends them. */
  setWanted(wanted: boolean): void {
    if (wanted === this.wanted) return;
    this.wanted = wanted;
    if (!this.enabled) this.picture = null;
  }

  /** How many pictures a second vision sends (from settings). */
  setExplainRate(rate: number): void {
    if (Number.isFinite(rate) && rate > 0) this.explainRate = rate;
  }

  /** Take in an `explain_frame`. Ignored while nothing shows it. */
  takePicture(message: ExplainFrame, now: number): void {
    if (!this.enabled && !this.wanted) return;
    this.pictureCount += 1;
    this.picture = {
      version: this.pictureCount,
      detector: message.detector,
      size: message.frame,
      image: message.image,
      receivedAt: now,
    };
  }

  /** Take in a `detections` message, to draw over the picture. */
  takeDetections(message: Detections, now: number): void {
    this.latestDetections = message;
    this.detectionsAt = now;
  }

  /** What to draw now. */
  state(now: number): ExplainState {
    if (!this.enabled) return "off";
    if (!this.picture) return "waiting";
    return now - this.picture.receivedAt > this.staleAfter() ? "stale" : "showing";
  }

  /** Seconds without a picture before we say it has stopped. */
  staleAfter(): number {
    return Math.max(MIN_STALE_SECONDS, MISSED_PICTURES_BEFORE_STALE / this.explainRate);
  }

  /**
   * The shape of the picture, width and height in pixels. Before a picture
   * arrives, the camera frame size from detections stands in for it.
   */
  frameSize(): FrameSize {
    return this.picture?.size ?? this.latestDetections?.frame ?? DEFAULT_FRAME;
  }

  /** The active detector's name: from the picture, else from detections. */
  detector(): string | null {
    return this.picture?.detector ?? this.latestDetections?.detector ?? null;
  }

  /** The caption for the active detector. */
  caption(): string {
    return captionFor(this.detector());
  }

  /** People detected recently, as fractions of the image. Empty if vision is down. */
  people(now: number): ImagePoint[] {
    if (!this.latestDetections || now - this.detectionsAt > STALE_AFTER_SECONDS) return [];
    return this.latestDetections.detections
      .filter((d) => d.kind === "person")
      .map((d) => ({ x: d.x, y: d.y }));
  }
}

/**
 * Where the picture goes on the screen: in the bottom right corner, at most
 * 30% of the screen's width and 40% of its height, keeping its shape, so
 * 16:9 and 4:3 pictures both fit. The game keeps running around it.
 */
export function pictureRect(screen: { width: number; height: number }, frame: FrameSize): Rect {
  const [frameWidth, frameHeight] = frame;
  const margin = Math.round(Math.min(screen.width, screen.height) * 0.02);
  if (!(frameWidth > 0 && frameHeight > 0 && screen.width > 0 && screen.height > 0)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const aspect = frameWidth / frameHeight;
  const width = Math.min(screen.width * 0.3, screen.height * 0.4 * aspect);
  const height = width / aspect;
  return {
    x: screen.width - margin - width,
    y: screen.height - margin - height,
    width,
    height,
  };
}

/** A point in the image (fractions) as a screen position inside the picture. */
export function imageToRect(point: ImagePoint, rect: Rect): { x: number; y: number } {
  return { x: rect.x + point.x * rect.width, y: rect.y + point.y * rect.height };
}

/** The four tape corners (fractions of the image) as screen positions. */
export function cornersToRect(corners: Corners, rect: Rect): { x: number; y: number }[] {
  return corners.map(([x, y]) => imageToRect({ x, y }, rect));
}

/** Base64 text → bytes, for decoding the JPEG. */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return bytes;
}
