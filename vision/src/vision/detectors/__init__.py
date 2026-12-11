"""All the detectors vision can run, and a way to pick one by name (SPEC.md V-3, V-6).

To add a detector:
1. Write a `Detector` subclass in a new file in this folder (see `base.py`).
2. Import it below and add it to `DETECTOR_CLASSES`.

The panel learns about it from vision's status message. Nothing else changes.
"""

from typing import Any

from vision.detectors.background import BackgroundDetector
from vision.detectors.base import Detector
from vision.detectors.dark_blobs import DarkBlobsDetector

DETECTOR_CLASSES: list[type[Detector]] = [
    BackgroundDetector,
    DarkBlobsDetector,
]

DEFAULT_DETECTOR = BackgroundDetector.name
"""The detector vision starts with when reading frames."""


def detector_names() -> list[str]:
    """Names of every registered detector, in registration order."""
    return [cls.name for cls in DETECTOR_CLASSES]


def create_detectors(settings: dict[str, Any]) -> dict[str, Detector]:
    """One instance of every registered detector, keyed by name.

    Vision keeps them all, so switching back to a detector finds it as it
    was (a background detector keeps what it learned).
    """
    return {cls.name: cls(settings) for cls in DETECTOR_CLASSES}


__all__ = ["DEFAULT_DETECTOR", "DETECTOR_CLASSES", "Detector", "create_detectors", "detector_names"]
