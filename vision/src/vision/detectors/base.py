"""The interface every detector implements (SPEC.md V-3).

A detector looks at one frame and says where things are. It answers in
normalized image coordinates (0 to 1, origin top left), so it never needs to
know how big the image is or how the camera is mounted.

To add a detector, write a subclass in a new file in this folder and add it
to `DETECTOR_CLASSES` in `detectors/__init__.py`.
"""

from abc import ABC, abstractmethod
from typing import Any

import cv2
import numpy as np


class Detector(ABC):
    """Base class for detectors.

    Subclasses set `name` and implement `detect` and `explain`.
    """

    name: str = ""
    """Short machine-readable name, e.g. "background". Shown in the panel."""

    def __init__(self, settings: dict[str, Any]) -> None:
        self.settings = settings

    def apply_settings(self, settings: dict[str, Any]) -> None:
        """Called when staff change exhibit settings (SPEC.md C-4b).

        Detectors read what they need from `self.settings` on each frame, so
        storing the new values is usually enough. Override this if a detector
        has to do more, such as resetting something it learned.
        """
        self.settings = settings

    @abstractmethod
    def detect(self, frame: np.ndarray) -> list[dict]:
        """Find things in a BGR frame.

        Returns detections as the contract describes them (SPEC.md C-3), e.g.
        {"kind": "person", "x": 0.41, "y": 0.66, "confidence": None}.
        """

    @abstractmethod
    def explain(self, frame: np.ndarray, detections: list[dict]) -> np.ndarray:
        """Show how this detector sees the frame, for the camera view.

        Returns a mask: a one-channel image with the frame's shape (it may be
        smaller), 0 where the detector saw nothing and anything else where it
        saw something.

        Vision turns the mask into the picture people see (see `explain.py`).
        It treats every non-zero pixel the same, so even if a detector
        returned the camera frame here by mistake, only a flat silhouette
        could come out. That is how the live image setting (PR-4) stays safe
        whatever a detector does.
        """

    def relearn(self) -> bool:
        """Forget what was learned and learn again (SPEC.md V-5).

        Returns True if this detector learns anything, False if there is
        nothing to re-learn. Detectors that learn (background subtraction)
        override this.
        """
        return False

    @property
    def learning(self) -> bool:
        """True while this detector can't find anyone yet, because it is still learning.

        Vision then sends no detections. An empty list would say the floor is
        empty, and the game would end for the people standing on it.
        """
        return False

    def status_note(self) -> str | None:
        """Something staff should know about this detector right now, or None.

        Shown in vision's status message, e.g. "learning the empty floor".
        """
        return None


def as_bgr(frame: np.ndarray) -> np.ndarray:
    """The frame as an 8-bit, three-channel BGR image.

    Cameras and clips normally give BGR already, but a grey (one-channel) or
    BGRA (four-channel) frame must not crash a detector. Anything else that
    isn't an image raises ValueError, which vision reports as a problem.
    """
    frame = np.asarray(frame)
    if frame.size == 0:
        raise ValueError("Empty frame")
    if frame.dtype != np.uint8:
        frame = np.clip(frame, 0, 255).astype(np.uint8)
    if frame.ndim == 2:
        return cv2.cvtColor(frame, cv2.COLOR_GRAY2BGR)
    if frame.ndim == 3 and frame.shape[2] == 1:
        return cv2.cvtColor(frame[:, :, 0], cv2.COLOR_GRAY2BGR)
    if frame.ndim == 3 and frame.shape[2] == 3:
        return frame
    if frame.ndim == 3 and frame.shape[2] == 4:
        return cv2.cvtColor(frame, cv2.COLOR_BGRA2BGR)
    raise ValueError(f"Not an image: array of shape {frame.shape}")


FEET_SHARE = 0.15
"""For "feet": how much of the bottom of a blob counts as feet, as a share of its height."""


def blob_positions(mask: np.ndarray, min_area: float, track_point: str = "middle") -> list[dict]:
    """Group a mask into blobs and report each big enough blob as a person.

    `mask` is non-zero where a detector saw something. Each connected group
    of marked pixels is one blob. Blobs covering less than `min_area` (a
    fraction of the image area) are ignored as noise. Each remaining blob
    becomes a detection (SPEC.md C-3).

    `track_point` (a setting) says which point of the blob to report:

    - "middle": the blob's centre. Right for a camera looking straight down.
    - "feet": the middle of its lowest part. From an angle, a standing person
      hides the floor behind them, so the middle of their outline lines up
      with a spot on the floor further away than where they stand. Their feet
      are on the floor, so they line up with the right spot. The camera has
      to be the right way up, so that feet are the lowest part.
    """
    height, width = mask.shape[:2]
    count, labels, stats, centres = cv2.connectedComponentsWithStats((mask > 0).astype(np.uint8))
    min_pixels = min_area * width * height
    found = []
    for label in range(1, count):  # label 0 is everything unmarked
        if stats[label, cv2.CC_STAT_AREA] < min_pixels:
            continue
        x, y = feet(labels, stats[label], label) if track_point == "feet" else centres[label]
        found.append(
            {
                "kind": "person",
                "x": round(float(x) / width, 4),
                "y": round(float(y) / height, 4),
                "confidence": None,  # rule-based, so no confidence (SPEC.md C-3)
            }
        )
    return found


def feet(labels: np.ndarray, stats: np.ndarray, label: int) -> tuple[float, float]:
    """The middle of the lowest part of one blob, in pixels."""
    left, top, width, height = (int(value) for value in stats[:4])
    rows = max(1, round(FEET_SHARE * height))
    first_row = top + height - rows
    lowest = labels[first_row : top + height, left : left + width] == label
    ys, xs = np.nonzero(lowest)
    return left + float(xs.mean()), first_row + float(ys.mean())
