"""Shared test helpers.

Tests that need a video file write one made of synthetic frames into
pytest's temporary folder. They are drawings, not camera footage, and pytest
deletes them afterwards. Vision itself never writes frames anywhere (PR-2).
"""

from collections.abc import Callable, Sequence
from pathlib import Path

import cv2
import cv2_enumerate_cameras
import numpy as np
import pytest


@pytest.fixture(autouse=True)
def no_real_cameras(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests give the same answer whatever is plugged into this computer."""
    monkeypatch.setattr(cv2_enumerate_cameras, "enumerate_cameras", lambda backend: [])


@pytest.fixture
def make_clip(tmp_path: Path) -> Callable[[Sequence[np.ndarray]], Path]:
    """Returns a function that writes frames to a temporary video file and gives its path."""

    def write(frames: Sequence[np.ndarray], name: str = "clip.avi") -> Path:
        path = tmp_path / name
        height, width = frames[0].shape[:2]
        # Motion JPEG in an AVI file is supported by every OpenCV build.
        writer = cv2.VideoWriter(str(path), cv2.VideoWriter.fourcc(*"MJPG"), 10, (width, height))
        assert writer.isOpened(), "OpenCV could not create a test video"
        for frame in frames:
            writer.write(frame)
        writer.release()
        return path

    return write
