"""The interface every detector implements (SPEC.md V-3).

A detector looks at one frame and says where things are. It answers in
normalized image coordinates (0 to 1, origin top left), so it never needs to
know how big the image is or how the camera is mounted.

To add a detector, write a subclass in a new file in this folder and add it
to `DETECTOR_CLASSES` in `detectors/__init__.py`.
"""

from abc import ABC, abstractmethod
from typing import Any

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
        """Draw how this detector sees the frame, for the how-it-works view.

        Returns a BGR image. Showing the detector's own working (a mask, say)
        rather than the camera picture keeps people unrecognisable (PR-4).
        """
