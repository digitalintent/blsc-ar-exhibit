"""The simplest possible people detector: find dark patches on a bright floor.

It turns the picture grey, marks every pixel darker than a fixed level, groups
neighbouring marked pixels into blobs and reports the centre of each big
enough blob as a person.

It is easy to fool: shadows, dark floor markings and dark clothes on a dark
floor all go wrong. That is useful for the exhibit's lesson, and it is enough
to prove the pipeline end to end on synthetic frames. The background
subtraction detector (SPEC.md V-4) is the one meant for real use.
"""

import cv2
import numpy as np

from vision.detectors.base import Detector

# Pixels darker than this (0 = black, 255 = white) count as "something there".
DARK_LEVEL = 100

# Blobs smaller than this fraction of the image are ignored as noise or tape.
MIN_AREA = 0.002

# Colours for the explain image, in BGR order.
MASK_COLOUR = (255, 255, 255)
MARK_COLOUR = (0, 200, 0)


class DarkBlobsDetector(Detector):
    name = "dark_blobs"

    def detect(self, frame: np.ndarray) -> list[dict]:
        height, width = frame.shape[:2]
        mask = dark_mask(frame)
        # Each connected group of marked pixels is one blob. Label 0 is the
        # background (everything unmarked), so skip it.
        count, _labels, stats, centres = cv2.connectedComponentsWithStats(mask)
        min_pixels = MIN_AREA * width * height
        return [
            {
                "kind": "person",
                "x": round(float(centres[label][0]) / width, 4),
                "y": round(float(centres[label][1]) / height, 4),
                "confidence": None,  # rule-based, so no confidence (SPEC.md C-3)
            }
            for label in range(1, count)
            if stats[label, cv2.CC_STAT_AREA] >= min_pixels
        ]

    def explain(self, frame: np.ndarray, detections: list[dict]) -> np.ndarray:
        """The dark-pixel mask in white, with a green ring on each detection."""
        height, width = frame.shape[:2]
        image = np.zeros((height, width, 3), dtype=np.uint8)
        image[dark_mask(frame) > 0] = MASK_COLOUR
        radius = max(4, min(width, height) // 30)
        for detection in detections:
            centre = (round(detection["x"] * width), round(detection["y"] * height))
            cv2.circle(image, centre, radius, MARK_COLOUR, thickness=2)
        return image


def dark_mask(frame: np.ndarray) -> np.ndarray:
    """255 where the frame is darker than DARK_LEVEL, 0 elsewhere."""
    grey = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    # A light blur first, so single noisy pixels don't become blobs.
    grey = cv2.GaussianBlur(grey, (5, 5), 0)
    _, mask = cv2.threshold(grey, DARK_LEVEL, 255, cv2.THRESH_BINARY_INV)
    return mask
