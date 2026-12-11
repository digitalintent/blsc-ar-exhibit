"""A pretend camera, so camera tests run anywhere, including CI, with no hardware.

`FakeCamera` has the methods vision uses on a `cv2.VideoCapture`. Tests can
unplug it, plug it back in, choose which controls it accepts, and make a
control change the picture when switched to manual, like many webcams do.
"""

import threading

import cv2
import numpy as np

AUTO_CONTROLS = (cv2.CAP_PROP_AUTO_EXPOSURE, cv2.CAP_PROP_AUTO_WB, cv2.CAP_PROP_AUTOFOCUS)


class FakeClock:
    """A clock that only moves when the test says so."""

    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


class FakeCamera:
    """Stands in for `cv2.VideoCapture`.

    Args:
        size: the picture size it really gives, whatever is asked for.
        picture: a fixed picture to send (copied each time), instead of grey.
        accepts: which automatic controls it lets vision switch off.
        changes_picture: controls whose manual setting makes the picture dark.
    """

    def __init__(
        self,
        size: tuple[int, int] = (640, 480),
        picture: np.ndarray | None = None,
        accepts: tuple[int, ...] = (),
        changes_picture: tuple[int, ...] = (),
    ) -> None:
        self.size = size
        self.picture = picture
        self.accepts = accepts
        self.changes_picture = changes_picture
        self.plugged_in = True
        self.released = False
        self.reads = 0
        self.settings: dict[int, float] = {}
        self.history: list[tuple[int, float]] = []
        self.dark = False
        self.read_delay: threading.Event | None = None

    def isOpened(self) -> bool:
        return self.plugged_in and not self.released

    def read(self) -> tuple[bool, np.ndarray | None]:
        if not self.plugged_in or self.released:
            return False, None
        if self.read_delay is not None:
            self.read_delay.wait(0.002)  # a camera waits for its next picture
        self.reads += 1
        if self.picture is not None:
            frame = self.picture.copy()
        else:
            width, height = self.size
            frame = np.full((height, width, 3), 40 if self.dark else 150, np.uint8)
        # Number each picture in its top-left pixel, so tests can tell them apart.
        frame[0, 0] = (self.reads % 256, self.reads // 256 % 256, 0)
        return True, frame

    def set(self, prop: int, value: float) -> bool:
        self.history.append((prop, value))
        if prop in (cv2.CAP_PROP_FRAME_WIDTH, cv2.CAP_PROP_FRAME_HEIGHT):
            return True  # accepted, but it keeps giving its own size
        if prop not in self.accepts:
            return False
        self.settings[prop] = value
        if prop in self.changes_picture:
            self.dark = value < 0.5  # manual (0 or 0.25): it jumps to a dark stored exposure
        return True

    def get(self, prop: int) -> float:
        return self.settings.get(prop, -1.0)

    def getBackendName(self) -> str:
        return "FAKE"

    def release(self) -> None:
        self.released = True


class FakeCameraRig:
    """Camera numbers and what's plugged into them. Its `open` replaces `open_camera`."""

    def __init__(self, cameras: dict[int, FakeCamera] | None = None) -> None:
        self.cameras = cameras if cameras is not None else {0: FakeCamera()}
        self.opens = 0

    def open(self, index: int) -> FakeCamera:
        self.opens += 1
        camera = self.cameras.get(index)
        if camera is None or not camera.plugged_in:
            closed = FakeCamera()
            closed.plugged_in = False
            return closed
        # Opening again gives a fresh connection to the same camera.
        camera.released = False
        return camera
