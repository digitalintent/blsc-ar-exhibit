/**
 * What the game currently knows about people on the floor.
 *
 * Detections arrive in camera image coordinates, at whatever rate vision
 * manages (5 to 60 a second, with gaps: SPEC.md C-5). This class:
 *
 *   1. turns each detection into a floor position in metres, using the
 *      calibration (SPEC.md G-1),
 *   2. drops anyone outside the floor, allowing a small margin,
 *   3. smooths the positions so the game can draw at 60 frames a second
 *      however often detections arrive (SPEC.md G-8), and
 *   4. forgets everyone when detections stop arriving, so a vision
 *      disconnect shows an empty floor rather than people frozen in place
 *      (SPEC.md G-7).
 *
 * SMOOTHING, AND WHY IT ISN'T IDENTITY
 *
 * Each detection becomes a "marker" that glides towards where that person
 * was last seen, instead of jumping there. To know which marker to move, we
 * pair each new detection with the nearest marker from the last message, if
 * one is close enough (MATCH_DISTANCE). That's all: it only says "this dot
 * probably moved from there to here". It is not who someone is. When people
 * cross, merge or split, markers can swap or jump, and that's fine, because
 * modes never rely on markers being the same person (SPEC.md G-3).
 */
import { DEFAULT_SETTINGS, type Corners, type Detections } from "@blsc/contract";
import {
  computeCalibration,
  FULL_IMAGE_CORNERS,
  floorToImage,
  imageToFloor,
  turnCorners,
  type Calibration,
  type CalibrationResult,
  type FloorPoint,
  type FloorRotation,
  type FloorSize,
  type Matrix3,
} from "./calibration.ts";

/** After this long without a detections message, treat the floor as unknown. */
export const STALE_AFTER_SECONDS = 1;

/**
 * People this far outside the tape (in metres) still count, placed on the
 * nearest edge. Someone standing on the tape has their middle slightly
 * outside it, and calibration is never perfect. Further out, they're ignored.
 */
export const EDGE_MARGIN_METRES = 0.3;

/**
 * A new detection continues an existing marker if it is within this
 * distance (metres). A brisk walk at the slowest detection rate (5 a second)
 * moves about 0.4 m between messages; 1 m leaves room for running children.
 */
export const MATCH_DISTANCE = 1;

/**
 * How quickly markers catch up with the latest detection, in seconds. After
 * this long a marker has covered about two thirds of the remaining distance.
 * Smaller is snappier but jerkier at low detection rates.
 */
export const SMOOTHING_SECONDS = 0.08;

/**
 * Keep a marker this long after its detection disappears. Detectors often
 * miss someone for a single frame; this stops their dot flickering.
 */
export const KEEP_MISSING_SECONDS = 0.3;

const DEFAULT_SIZE: FloorSize = DEFAULT_SETTINGS.floor;

/** Where a detection is, and whether that's really inside the tape or was moved to the edge. */
interface Sighting {
  at: FloorPoint;
  insideTape: boolean;
}

interface Marker {
  /** Where we draw it now. */
  position: FloorPoint;
  /** Where the latest detection says it is. */
  target: FloorPoint;
  /** False for someone just outside the tape, shown on the edge. */
  insideTape: boolean;
  /** When a detection last matched it, in seconds. */
  seenAt: number;
}

export class Floor {
  private tapeCorners: Corners = FULL_IMAGE_CORNERS;
  private rotation: FloorRotation = 0;
  private calibration: Calibration;
  private markers: Marker[] = [];
  private receivedAt = -Infinity;

  constructor(size: FloorSize = DEFAULT_SIZE) {
    // The full image always calibrates, for any valid floor size.
    this.calibration = calibrate(FULL_IMAGE_CORNERS, size) ?? fallbackCalibration();
  }

  /** The floor size in metres. */
  get size(): FloorSize {
    return { ...this.calibration.floor };
  }

  /** The tape corners in use, as fractions of the camera image. */
  get corners(): Corners {
    return this.tapeCorners;
  }

  /** Floor (metres) → camera image (fractions), for laying camera pictures over the floor. */
  get toImage(): Matrix3 | null {
    return floorToImage(this.calibration);
  }

  /**
   * Use new tape corners. If they can't make a floor, the old calibration
   * stays in place and the result says why.
   */
  setCorners(corners: Corners): CalibrationResult {
    return this.recalibrate(corners, this.calibration.floor, this.rotation);
  }

  /** Change the floor size (from settings). Invalid sizes are refused. */
  setSize(size: FloorSize): CalibrationResult {
    return this.recalibrate(this.tapeCorners, size, this.rotation);
  }

  /**
   * Turn the floor to match the wall (the `floor_rotation` setting), in
   * degrees clockwise. See `turnCorners`.
   */
  setRotation(rotation: FloorRotation): CalibrationResult {
    return this.recalibrate(this.tapeCorners, this.calibration.floor, rotation);
  }

  /** Take in a detections message. `now` is in seconds. */
  update(message: Detections, now: number): void {
    // After a gap, start afresh rather than sliding in from old positions.
    if (!this.isLive(now)) this.markers = [];
    this.receivedAt = now;

    const sightings = message.detections
      .filter((d) => d.kind === "person")
      .map((d) => this.toFloor([d.x, d.y]))
      .filter((s): s is Sighting => s !== null);
    this.matchMarkers(sightings, now);
  }

  /**
   * Move every marker a little towards its target. Call once per frame
   * with the time since the last frame, in seconds.
   */
  advance(dt: number): void {
    if (!(dt > 0)) return;
    // Exponential smoothing: cover the same fraction of the remaining
    // distance in the same time, whatever the frame rate.
    const fraction = 1 - Math.exp(-dt / SMOOTHING_SECONDS);
    for (const marker of this.markers) {
      marker.position.x += (marker.target.x - marker.position.x) * fraction;
      marker.position.y += (marker.target.y - marker.position.y) * fraction;
    }
  }

  /** True if detections have arrived recently. */
  isLive(now: number): boolean {
    return now - this.receivedAt <= STALE_AFTER_SECONDS;
  }

  /** People on the floor now, in metres, smoothed. Empty if vision is down. */
  people(now: number): FloorPoint[] {
    if (!this.isLive(now)) return [];
    return this.markers.map((marker) => ({ ...marker.position }));
  }

  /**
   * The people inside the tape, leaving out anyone just outside it. Choosing
   * by standing in a circle uses this, so someone watching from beside the
   * floor can't choose (SPEC.md SH-4).
   */
  peopleInsideTape(now: number): FloorPoint[] {
    if (!this.isLive(now)) return [];
    return this.markers.filter((m) => m.insideTape).map((m) => ({ ...m.position }));
  }

  /** Calibrate from these, and keep them only if they make a floor. */
  private recalibrate(
    corners: Corners,
    size: FloorSize,
    rotation: FloorRotation,
  ): CalibrationResult {
    const result = computeCalibration(turnCorners(corners, rotation), size);
    if (!result.ok) return result;
    const { width, height } = this.calibration.floor;
    const moved = size.width !== width || size.height !== height || rotation !== this.rotation;
    this.tapeCorners = corners;
    this.rotation = rotation;
    this.calibration = result.calibration;
    // Old markers are in the old floor's metres. The next message brings
    // everyone back, so just let them go.
    if (moved) this.markers = [];
    return result;
  }

  /** Image point → floor point, or null if it's off the floor. */
  private toFloor(point: [number, number]): Sighting | null {
    const p = imageToFloor(this.calibration, point);
    if (!p) return null;
    const { width, height } = this.calibration.floor;
    const m = EDGE_MARGIN_METRES;
    if (p.x < -m || p.y < -m || p.x > width + m || p.y > height + m) return null;
    const at = { x: clamp(p.x, 0, width), y: clamp(p.y, 0, height) };
    return { at, insideTape: at.x === p.x && at.y === p.y };
  }

  /**
   * Pair new positions with existing markers, closest pairs first.
   * Unpaired positions become new markers; unpaired markers are kept for a
   * moment (KEEP_MISSING_SECONDS) in case the detector briefly missed them.
   */
  private matchMarkers(sightings: Sighting[], now: number): void {
    const pairs: { marker: number; position: number; distance: number }[] = [];
    this.markers.forEach((marker, m) => {
      sightings.forEach(({ at }, p) => {
        const distance = Math.hypot(marker.target.x - at.x, marker.target.y - at.y);
        if (distance <= MATCH_DISTANCE) pairs.push({ marker: m, position: p, distance });
      });
    });
    pairs.sort((a, b) => a.distance - b.distance);

    const usedMarkers = new Set<number>();
    const usedPositions = new Set<number>();
    for (const pair of pairs) {
      if (usedMarkers.has(pair.marker) || usedPositions.has(pair.position)) continue;
      usedMarkers.add(pair.marker);
      usedPositions.add(pair.position);
      const marker = this.markers[pair.marker]!;
      const sighting = sightings[pair.position]!;
      marker.target = { ...sighting.at };
      marker.insideTape = sighting.insideTape;
      marker.seenAt = now;
    }

    const kept = this.markers.filter(
      (marker, m) => usedMarkers.has(m) || now - marker.seenAt <= KEEP_MISSING_SECONDS,
    );
    const added = sightings
      .filter((_, p) => !usedPositions.has(p))
      .map(({ at, insideTape }) => ({
        position: { ...at },
        target: { ...at },
        insideTape,
        seenAt: now,
      }));
    this.markers = [...kept, ...added];
  }
}

function calibrate(corners: Corners, size: FloorSize): Calibration | null {
  const result = computeCalibration(corners, size);
  return result.ok ? result.calibration : null;
}

/** Only used if the constructor is given a nonsense floor size. */
function fallbackCalibration(): Calibration {
  return calibrate(FULL_IMAGE_CORNERS, DEFAULT_SIZE)!;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
