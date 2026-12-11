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
        """Show how this detector sees the frame, for the how-it-works view.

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


def blob_centres(mask: np.ndarray, min_area: float) -> list[dict]:
    """Group a mask into blobs and report each big enough blob as a person.

    `mask` is non-zero where a detector saw something. Each connected group
    of marked pixels is one blob. Blobs covering less than `min_area` (a
    fraction of the image area) are ignored as noise. The centre of each
    remaining blob becomes a detection (SPEC.md C-3).
    """
    height, width = mask.shape[:2]
    count, _labels, stats, centres = cv2.connectedComponentsWithStats((mask > 0).astype(np.uint8))
    min_pixels = min_area * width * height
    # Label 0 is everything unmarked, so start at 1.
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
