/**
 * The words on the how-it-works view (SPEC.md G-9). Edit freely: wording
 * will change after feedback from the science centre (SPEC.md section 3).
 *
 * One caption per detector, keyed by the detector's name as vision reports
 * it. A detector that isn't listed gets FALLBACK_CAPTION.
 */

export const CAPTIONS: Record<string, string> = {
  background:
    "What the computer sees: it compares each picture with the empty floor and marks what changed.",
  dark_blobs:
    "What the computer sees: it marks anything darker than the floor. Simple, but shadows and dark clothes can fool it.",
  simulated:
    "Pretend people, made up by the computer for testing. There is no camera picture, only where they are.",
  mouse:
    "People placed with a mouse or a finger, for testing. There is no camera picture, only where they are.",
};

export const FALLBACK_CAPTION = "What the computer sees, and where it thinks the people are.";

/** Explains what the game draws over the picture. */
export const LEGEND =
  "Yellow circles: the people it found. Each one becomes a player in the game. Blue line: the edge of the floor.";

/** Shown in place of the picture before the first one arrives. */
export const WAITING_FOR_PICTURE = "Waiting for the camera picture…";

/** Shown in place of the picture when pictures stop arriving. */
export const PICTURE_STOPPED = "The camera picture has stopped.";

/** The caption for a detector, or the fallback if it has none. */
export function captionFor(detector: string | null | undefined): string {
  if (detector && Object.hasOwn(CAPTIONS, detector)) return CAPTIONS[detector]!;
  return FALLBACK_CAPTION;
}
