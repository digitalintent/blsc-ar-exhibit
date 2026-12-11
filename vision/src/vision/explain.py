"""Explain images: what the how-it-works view shows (SPEC.md C-4a, G-9, PR-4).

An explain image is put together from three parts:

    camera picture  (only if the live image setting allows it)
  + detector mask   (what the detector marked as "something here")
  + markers         (a ring on each detection)

The live image setting decides which parts are used:

    raw      camera picture, mask tinted on top, markers
    blurred  heavily blurred camera picture, mask tinted on top, markers
    mask     the mask in white on black, markers. No camera picture.
    hidden   markers on a plain background. No camera picture, no mask.

`camera_picture` is the only function here that reads the camera frame, and
it returns nothing unless the setting is `raw` or `blurred`. The mask is
reduced to plain yes/no pixels before use, so whatever a detector hands
back, no camera texture survives under `mask` or `hidden`.

Images are small (EXPLAIN_WIDTH pixels wide), encoded as JPEG in memory and
sent as base64 text. Nothing is ever written to disk (PR-2).
"""

import base64

import cv2
import numpy as np

from vision.detectors.base import as_bgr

# Explain images are this many pixels wide. The height keeps the camera's shape,
# so 320 x 240 for a 4:3 camera and 320 x 180 for 16:9.
EXPLAIN_WIDTH = 320

JPEG_QUALITY = 70

# Colours in BGR order.
BACKGROUND_COLOUR = (0, 0, 0)  # black
MASK_COLOUR = (255, 255, 255)  # white
TINT_COLOUR = (255, 255, 0)  # cyan, laid over the camera picture
MARKER_COLOUR = (0, 220, 0)  # green

# How strongly the mask tint covers the camera picture, 0 to 1.
TINT_STRENGTH = 0.5

# For `blurred`: the picture is shrunk to this many pixels wide and stretched
# back. Nothing smaller than 1/16 of the image (a face, a logo) survives.
BLUR_WIDTH = 20

# The settings that allow the camera picture at all.
SHOWS_CAMERA = {"raw", "blurred"}


def explain_image(
    live_image: str,
    frame_size: tuple[int, int],
    detections: list[dict],
    frame: np.ndarray | None = None,
    mask: np.ndarray | None = None,
) -> np.ndarray:
    """Build the explain image the live image setting allows, as a small BGR image.

    Args:
        live_image: the live image setting: "raw", "blurred", "mask" or "hidden".
        frame_size: width and height of the camera frame the detections came from.
        detections: the detections to mark, in normalized coordinates.
        frame: the camera frame, or None if there is none (simulated people).
        mask: the detector's `explain()` output, or None.
    """
    width, height = explain_size(frame_size)
    picture = camera_picture(live_image, frame, width, height)
    if picture is None:
        image = np.full((height, width, 3), BACKGROUND_COLOUR, dtype=np.uint8)
    else:
        image = picture

    if mask is not None and live_image != "hidden":
        marked = yes_no_mask(mask, width, height)
        if picture is None:
            image[marked] = MASK_COLOUR
        else:
            tint = np.array(TINT_COLOUR, dtype=np.float32)
            image[marked] = (image[marked] * (1 - TINT_STRENGTH) + tint * TINT_STRENGTH).astype(
                np.uint8
            )

    draw_markers(image, detections)
    return image


def explain_size(frame_size: tuple[int, int]) -> tuple[int, int]:
    """Width and height of the explain image for a camera frame of this size."""
    frame_width, frame_height = frame_size
    height = max(1, round(EXPLAIN_WIDTH * frame_height / max(1, frame_width)))
    return EXPLAIN_WIDTH, height


def camera_picture(
    live_image: str, frame: np.ndarray | None, width: int, height: int
) -> np.ndarray | None:
    """The camera picture, shrunk to the explain size, if the setting allows it.

    This is the only place the camera frame is used. Any setting other than
    `raw` or `blurred` (including one we don't recognise) gets no picture.
    """
    if frame is None or live_image not in SHOWS_CAMERA:
        return None
    picture = cv2.resize(as_bgr(frame), (width, height), interpolation=cv2.INTER_AREA)
    if live_image == "blurred":
        # Shrink to a few pixels and stretch back: only big patches of colour remain.
        tiny_height = max(1, round(BLUR_WIDTH * height / width))
        tiny = cv2.resize(picture, (BLUR_WIDTH, tiny_height), interpolation=cv2.INTER_AREA)
        picture = cv2.resize(tiny, (width, height), interpolation=cv2.INTER_LINEAR)
    return picture


def yes_no_mask(mask: np.ndarray, width: int, height: int) -> np.ndarray:
    """The detector's mask as True/False pixels at the explain size.

    Every non-zero pixel becomes True, whatever its value, so no shading from
    the camera can come through. A mask that isn't an image gives all False.
    """
    mask = np.asarray(mask)
    if mask.ndim == 3:
        mask = mask.max(axis=2)  # marked in any channel counts as marked
    if mask.ndim != 2 or mask.size == 0:
        return np.zeros((height, width), dtype=bool)
    marked = np.where(mask > 0, 255, 0).astype(np.uint8)
    marked = cv2.resize(marked, (width, height), interpolation=cv2.INTER_NEAREST)
    return marked > 0


def draw_markers(image: np.ndarray, detections: list[dict]) -> None:
    """A ring with a dot in the middle on each detection."""
    height, width = image.shape[:2]
    radius = max(4, width // 40)
    for detection in detections:
        centre = (round(detection["x"] * width), round(detection["y"] * height))
        cv2.circle(image, centre, radius, MARKER_COLOUR, thickness=2)
        cv2.circle(image, centre, 2, MARKER_COLOUR, thickness=-1)


def encode_jpeg(image: np.ndarray) -> str:
    """The image as a base64 JPEG, made in memory (never on disk)."""
    ok, encoded = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
    if not ok:
        raise ValueError("Could not encode the explain image")
    return base64.b64encode(encoded.tobytes()).decode("ascii")
