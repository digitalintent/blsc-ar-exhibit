"""Frame sources: where vision gets its images from (SPEC.md V-1, V-8).

Every source works the same way, so the rest of vision doesn't care whether
frames come from a ceiling camera, a webcam or a recorded clip:

    frame = source.read()        # a BGR image (numpy array), or None
    width, height = source.frame_size
    source.close()

Frames only ever live in memory. Sources never write them anywhere (PR-2).

A source never raises while reading. If it can't deliver a frame, `read`
returns None and `problem` says why in plain words, for the panel's status.
"""

import logging
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np

log = logging.getLogger("vision")


class FrameSource(Protocol):
    """What every frame source provides: a video file here, a camera in `camera.py`."""

    description: str
    """Short human-readable name, e.g. "Video file clip.mp4", shown in status."""

    problem: str | None
    """Why the source can't deliver frames right now, or None if it's fine."""

    session: int
    """Goes up each time the source starts afresh (a camera plugged back in).
    Vision then re-learns the background, since the view may have changed."""

    controls_locked: bool | None
    """Whether exposure, white balance and focus are locked (V-2), or None if
    the source isn't a camera."""

    @property
    def frame_size(self) -> tuple[int, int] | None:
        """Width and height in pixels, or None if not known yet."""
        ...

    def read(self) -> np.ndarray | None:
        """The next frame as a BGR image, or None if no frame is available."""
        ...

    def close(self) -> None:
        """Release the camera or file."""
        ...


class VideoFileSource:
    """Plays a recorded clip as if it were the camera (SPEC.md V-8).

    By default the clip loops forever, so the exhibit (or a test) can run on
    it unattended. Frames are read as fast as vision asks for them; vision's
    own rate setting paces playback.
    """

    def __init__(self, path: str | Path, loop: bool = True) -> None:
        self.path = Path(path)
        self.loop = loop
        self.description = f"Video file {self.path.name}"
        self.problem: str | None = None
        self.session = 1  # looping back to the start isn't a fresh start
        self.controls_locked: bool | None = None  # not a camera
        self._size: tuple[int, int] | None = None
        self._capture: cv2.VideoCapture | None = None
        self._open()

    @property
    def frame_size(self) -> tuple[int, int] | None:
        return self._size

    def read(self) -> np.ndarray | None:
        if self._capture is None:
            return None
        ok, frame = self._capture.read()
        if not ok and self.loop:
            # End of the clip: start again from the beginning. Reopening the
            # file is more reliable than seeking, which some codecs don't support.
            self._open()
            if self._capture is None:
                return None
            ok, frame = self._capture.read()
        if not ok:
            self._fail("The clip has ended" if not self.loop else "The clip has no frames")
            return None
        self._size = (frame.shape[1], frame.shape[0])
        return frame

    def close(self) -> None:
        if self._capture is not None:
            self._capture.release()
            self._capture = None

    def _open(self) -> None:
        self.close()
        if not self.path.is_file():
            self._fail(f"Video file not found: {self.path}")
            return
        capture = cv2.VideoCapture(str(self.path))
        if not capture.isOpened():
            capture.release()
            self._fail(f"Could not open video file: {self.path}")
            return
        self._capture = capture
        width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        if width > 0 and height > 0:
            self._size = (width, height)

    def _fail(self, problem: str) -> None:
        """Stop reading and remember why. Logged once, not on every frame."""
        self.close()
        if problem != self.problem:
            log.error("%s", problem)
        self.problem = problem
