"""The simplest possible people detector: find dark patches on a bright floor.

It turns the picture grey, marks every pixel darker than a fixed level, groups
neighbouring marked pixels into blobs and reports each big enough blob as a
person.

It is easy to fool: shadows, dark floor markings and dark clothes on a dark
floor all go wrong. That is useful for the exhibit's lesson, and it is enough
to prove the pipeline end to end on synthetic frames. The background
subtraction detector (SPEC.md V-4) is the one meant for real use.
"""

import cv2
import numpy as np

from vision.detectors.base import Detector, as_bgr, blob_positions

# Pixels darker than this (0 = black, 255 = white) count as "something there".
DARK_LEVEL = 100

# Blobs smaller than this fraction of the image are ignored as noise or tape.
MIN_AREA = 0.002


class DarkBlobsDetector(Detector):
    name = "dark_blobs"

    def detect(self, frame: np.ndarray) -> list[dict]:
        return blob_positions(dark_mask(frame), MIN_AREA, self.settings["track_point"])

    def explain(self, frame: np.ndarray, detections: list[dict]) -> np.ndarray:
        """The dark-pixel mask: what this detector counts as "something there"."""
        return dark_mask(frame)


def dark_mask(frame: np.ndarray) -> np.ndarray:
    """255 where the frame is darker than DARK_LEVEL, 0 elsewhere."""
    grey = cv2.cvtColor(as_bgr(frame), cv2.COLOR_BGR2GRAY)
    # A light blur first, so single noisy pixels don't become blobs.
    grey = cv2.GaussianBlur(grey, (5, 5), 0)
    _, mask = cv2.threshold(grey, DARK_LEVEL, 255, cv2.THRESH_BINARY_INV)
    return mask
