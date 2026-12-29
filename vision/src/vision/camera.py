"""The camera source: a USB camera or laptop webcam (SPEC.md V-1, V-2, D-1).

A camera works like any other frame source (see `sources.py`), with three
things a video file doesn't need:

1. **A reading thread.** `capture.read()` waits for the camera's next
   picture, which would hold up everything else vision does. So a background
   thread reads pictures as they arrive and keeps only the latest one.
   `read()` hands that one over without waiting.

2. **Warm-up.** For the first second or two a camera adjusts its exposure
   and colour, so its pictures keep changing. The thread throws those away,
   so the background detector never learns a half-adjusted floor. Status
   says "warming up" meanwhile.

3. **Unplug and replug.** If the camera stops sending pictures, the thread
   closes it, reports `camera_connected: false` and tries to open it again
   every few seconds. When it comes back, everything starts afresh.

A broken driver can also stop answering altogether, in the middle of a read or
an open. Nothing in this process can interrupt that, so `hung` says it has
happened and vision exits, to be started again (SPEC.md R-2).

**Which camera.** Staff choose one by name on the panel or in the installer
(`choose`). Camera numbers can change when something is plugged in, so the name
is looked up again each time the camera is opened. If the chosen camera isn't
there, vision says so and keeps looking. It never uses another one instead.

After warm-up, vision tries to lock exposure, white balance and focus so the
picture stays steady (V-2). Cameras differ a lot here, so this is best
effort: see `lock_controls`.

Frames only ever live in memory (PR-2).
"""

import logging
import sys
import threading
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Any

import cv2
import cv2_enumerate_cameras
import numpy as np

log = logging.getLogger("vision")

WARMUP_SECONDS = 2.0
"""Pictures thrown away after the camera opens, while it adjusts itself."""

RETRY_SECONDS = 3.0
"""How often to try opening a camera that isn't there."""

FAILED_READS_BEFORE_LOST = 10
"""Failed reads in a row (about half a second) before the camera counts as gone."""

STALLED_SECONDS = 5.0
"""A camera that hasn't sent a picture for this long is reported as a problem."""

HUNG_SECONDS = 30.0
"""A single piece of camera work that hasn't finished after this long never
will. Generous: opening a camera or locking its controls can take a while."""

SETTLE_FRAMES = 15
"""Pictures to wait (about half a second) after changing a camera control."""

PICTURE_CHANGE_LIMIT = 12
"""How far (in levels of 0 to 255) the average colour may move when a control
is locked. More than this means the camera's manual setting isn't the one it
had settled on, so the control goes back to automatic."""

Capture = Any
"""A `cv2.VideoCapture`, or a stand-in with the same methods in tests."""

OpenCapture = Callable[[int], Capture]
"""Opens camera number N and returns its capture object."""


def camera_backend() -> int:
    """The OpenCV camera backend to use on this operating system.

    - Windows: DirectShow. It opens a webcam in about a second and accepts
      exposure and white balance settings. Media Foundation (MSMF, OpenCV's
      default) can take many seconds to open, and failed to open the test
      laptop's webcam at all.
    - macOS: AVFoundation, the only camera backend there.
    - Linux: Video4Linux2 (V4L2), the standard camera interface.
    """
    if sys.platform == "win32":
        return cv2.CAP_DSHOW
    if sys.platform == "darwin":
        return cv2.CAP_AVFOUNDATION
    if sys.platform.startswith("linux"):
        return cv2.CAP_V4L2
    return cv2.CAP_ANY


def open_camera(index: int) -> Capture:
    """Open camera number `index` with this system's backend."""
    return cv2.VideoCapture(index, camera_backend())


MAX_NAME_LENGTH = 200
"""The contract's limit on a camera's name."""


def connected_cameras() -> list[dict]:
    """The cameras plugged in, as `{"index": 0, "name": "Integrated Webcam"}`.

    Only asks the operating system, without opening any camera, so it's safe
    while one is in use. The numbers are the ones `open_camera` takes. Empty if
    there are none or the system won't say.
    """
    try:
        found = cv2_enumerate_cameras.enumerate_cameras(camera_backend())
        cameras = [
            {
                "index": camera.index,
                "name": (camera.name or "").strip()[:MAX_NAME_LENGTH] or f"Camera {camera.index}",
            }
            for camera in found
        ]
    except Exception as error:  # a broken driver must not stop vision
        log.warning("Could not list the cameras: %s", error)
        return []
    return sorted(cameras, key=lambda camera: camera["index"])


def find_camera(choice: dict, cameras: list[dict]) -> int | None:
    """The number the chosen camera has now, or None if it isn't plugged in."""
    if not cameras:
        return choice["index"]  # the system won't say, so go by the number
    if choice in cameras:
        return choice["index"]
    return next((c["index"] for c in cameras if c["name"] == choice["name"]), None)


def open_failure_message(index: int) -> str:
    """Plain-words reason for a camera that won't open, with a hint for this OS."""
    text = (
        f"Could not open camera {index}. Is it plugged in, and not in use by another app? "
        f"Trying again every {RETRY_SECONDS:g} seconds."
    )
    if sys.platform == "darwin":
        text += (
            " On macOS, your terminal app needs camera access: System Settings >"
            " Privacy & Security > Camera."
        )
    elif sys.platform == "win32":
        text += (
            " On Windows, check Settings > Privacy & security > Camera >"
            " Let desktop apps access your camera."
        )
    return text


class CameraSource:
    """Frames from a USB camera or webcam, read on a background thread.

    Args:
        index: which camera to use until staff choose one, counting from 0. A
            laptop's built-in webcam is usually 0. `python -m vision
            --list-cameras` shows what's there.
        size: the picture size to ask for, (width, height). The camera may
            give a different one; `frame_size` says what it actually gives.
        open_capture: opens a camera. Tests pass a fake camera here.
        warmup_seconds: how long to let the camera adjust before using it.
        lock: whether to try locking exposure, white balance and focus.
        background: run the reading thread. Tests turn it off and call
            `step()` themselves, one piece of work at a time.
        clock: the time in seconds. Tests pass a pretend clock.
        list_cameras: lists what's plugged in. Tests pass a pretend list.
        open_now: open the camera straight away. Vision turns it off and calls
            `start` once it knows which camera staff chose.
    """

    def __init__(
        self,
        index: int = 0,
        size: tuple[int, int] = (1280, 720),
        *,
        open_capture: OpenCapture = open_camera,
        warmup_seconds: float = WARMUP_SECONDS,
        lock: bool = True,
        background: bool = True,
        clock: Callable[[], float] = time.monotonic,
        list_cameras: Callable[[], list[dict]] = connected_cameras,
        open_now: bool = True,
    ) -> None:
        self.index = index
        self._default_index = index
        self._list_cameras = list_cameras
        self._choice: dict | None = None  # what staff chose
        self._choice_changed = False
        self._open_name: str | None = None  # what the open camera is called, if known
        self.requested_size = size
        self.warmup_seconds = warmup_seconds
        self.lock = lock
        self._open_capture = open_capture
        self._clock = clock

        self.session = 0
        """Counts how often the camera has been opened. A change means a fresh start."""
        self.controls_locked: bool | None = False
        """Whether exposure, white balance and focus are locked (V-2)."""
        self._controls_note: str | None = None
        self._locked_controls: list[Control] = []

        self._capture: Capture | None = None
        self._problem: str | None = None
        self._size: tuple[int, int] | None = None
        self._next_open_at = 0.0
        self._opened_at = 0.0
        self._last_read_at = 0.0
        self._failed_reads = 0
        self._settled = False
        # When the reading thread began the step it is in, or None between steps.
        self._step_began_at: float | None = None

        # The latest picture, shared between the reading thread and read().
        self._lock = threading.Lock()
        self._latest: np.ndarray | None = None
        self._latest_number = 0
        self._returned_number = 0

        self._background = background
        self._started = False
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        if open_now:
            self.start()

    def start(self) -> None:
        """Open the camera and start reading. Does nothing the second time."""
        if self._started:
            return
        self._started = True
        self._choice_changed = False
        # The reading thread opens the camera, so a slow driver holds nothing
        # up and a stuck one is noticed (`hung`). Except on macOS, where the
        # camera permission prompt can only appear when the camera is first
        # opened from the main thread.
        if not self._background or sys.platform == "darwin":
            self._open()
        if self._background:
            self._thread = threading.Thread(target=self._run, name="camera", daemon=True)
            self._thread.start()

    def choose(self, choice: dict | None) -> None:
        """Use the camera staff chose, or with None the one vision started with.

        The reading thread does the switching, so this never waits for a camera.
        """
        if choice != self._choice:
            self._choice = choice
            self._choice_changed = True

    # --- The FrameSource interface, used by vision's main loop ---

    @property
    def description(self) -> str:
        """E.g. "Camera 0, 1280x720", with "warming up" or a note on the controls."""
        text = f"Camera {self.index}"
        if self._choice is not None:
            text = f"{self._choice['name']} (camera {self.index})"
        if self._size is not None:
            text += f", {self._size[0]}x{self._size[1]}"
        if self._capture is not None and not self._settled:
            text += ", warming up"
        elif self._controls_note:
            text += f" ({self._controls_note})"
        return text

    @property
    def problem(self) -> str | None:
        """Why the camera can't deliver pictures right now, or None."""
        if self._problem is not None:
            return self._problem
        # Locking the controls can take longer than this, so not while starting.
        if self._settled and self._clock() - self._last_read_at > STALLED_SECONDS:
            return (
                f"Camera {self.index} has not sent a picture for over {STALLED_SECONDS:g} seconds."
            )
        return None

    @property
    def starting(self) -> bool:
        """True while the camera is being opened, warming up or having its controls locked."""
        return self._problem is None and not self._settled

    @property
    def frame_size(self) -> tuple[int, int] | None:
        return self._size

    @property
    def hung(self) -> bool:
        """True if the reading thread is stuck inside the camera driver."""
        began = self._step_began_at
        return began is not None and self._clock() - began > HUNG_SECONDS

    def read(self) -> np.ndarray | None:
        """The newest picture, or None if there's no new one since the last call.

        Never waits for the camera. Returns None while warming up and while
        the camera is disconnected.
        """
        with self._lock:
            if self._latest_number == self._returned_number:
                return None
            self._returned_number = self._latest_number
            return self._latest

    def close(self) -> None:
        """Stop the reading thread and let go of the camera."""
        if self._thread is not None:
            self._stop.set()
            self._thread.join(timeout=2)
            if self._thread.is_alive():
                # Stuck inside the camera driver. It's a daemon thread, so it
                # won't keep vision from exiting.
                log.warning("Camera %d did not stop in time", self.index)
                return
            self._thread = None
        self._release()

    # --- The reading thread ---

    def _run(self) -> None:
        while not self._stop.is_set():
            # Catch everything: the thread must keep going whatever the driver does.
            self._step_began_at = self._clock()
            try:
                wait = self.step()
            except Exception:
                log.exception("Camera %d: unexpected error, starting again", self.index)
                self._lose(f"Camera {self.index} had an unexpected error.")
                wait = RETRY_SECONDS
            self._step_began_at = None
            if wait > 0:
                self._stop.wait(wait)  # wakes early if close() is called
        self._release()

    def step(self) -> float:
        """Do one piece of the reading thread's work.

        Opens the camera if it's due, otherwise reads one picture. Returns how
        many seconds to wait before the next step, so a missing or failing
        camera never spins the CPU.
        """
        if self._choice_changed:
            self._choice_changed = False
            if not self._already_open(self._choice):
                self._forget_camera()
                self._set_problem(None)  # it was about the other camera
                self._next_open_at = self._clock()
        if self._capture is None:
            wait = self._next_open_at - self._clock()
            if wait > 0:
                return min(wait, 0.5)
            self._open()
            return 0.0

        try:
            ok, frame = self._capture.read()
        except cv2.error:
            ok, frame = False, None
        if not ok or frame is None:
            self._failed_reads += 1
            if self._failed_reads >= FAILED_READS_BEFORE_LOST:
                self._lose(
                    f"Camera {self.index} stopped sending pictures (unplugged?). "
                    f"Trying again every {RETRY_SECONDS:g} seconds."
                )
            return 0.05

        self._failed_reads = 0
        self._last_read_at = self._clock()
        self._size = (frame.shape[1], frame.shape[0])
        if not self._settled:
            if self._clock() - self._opened_at < self.warmup_seconds:
                return 0.0  # still warming up: throw this picture away
            self._settle()
            return 0.0
        with self._lock:
            self._latest = frame
            self._latest_number += 1
        return 0.0

    def _already_open(self, choice: dict | None) -> bool:
        """Whether the choice is the camera in use, so there's nothing to switch.

        Opening a camera again takes many seconds and interrupts the game. Goes
        by the name it had when opened, as numbers can change since.
        """
        if self._capture is None:
            return False
        if choice is None:
            return self.index == self._default_index
        if self._open_name != choice["name"]:
            return False
        twins = [c for c in self._list_cameras() if c["name"] == choice["name"]]
        return len(twins) == 1 or self.index == choice["index"]

    def _open(self) -> None:
        choice = self._choice
        cameras = self._list_cameras()
        if choice is None:
            self.index = self._default_index
        else:
            index = find_camera(choice, cameras)
            if index is None:
                self._set_problem(
                    f"The chosen camera, {choice['name']}, isn't plugged in. "
                    f"Looking again every {RETRY_SECONDS:g} seconds."
                )
                self._next_open_at = self._clock() + RETRY_SECONDS
                return
            self.index = index
        try:
            capture = self._open_capture(self.index)
        except Exception as error:  # a broken driver must not stop vision
            log.warning("Camera %d: error while opening: %s", self.index, error)
            capture = None
        if capture is None or not capture.isOpened():
            if capture is not None:
                capture.release()
            self._set_problem(open_failure_message(self.index))
            self._next_open_at = self._clock() + RETRY_SECONDS
            return
        width, height = self.requested_size
        capture.set(cv2.CAP_PROP_FRAME_WIDTH, width)
        capture.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
        self._capture = capture
        self._open_name = next((c["name"] for c in cameras if c["index"] == self.index), None)
        self.session += 1
        self._opened_at = self._last_read_at = self._clock()
        self._failed_reads = 0
        self._settled = False
        self._set_problem(None)
        log.info(
            "Camera %d opened (%s), asked for %dx%d, warming up for %g seconds",
            self.index,
            backend_name(capture),
            width,
            height,
            self.warmup_seconds,
        )

    def _settle(self) -> None:
        """Warm-up is over: lock the controls (if asked) and start delivering pictures."""
        assert self._capture is not None
        width, height = self._size or self.requested_size
        if (width, height) != self.requested_size:
            log.info(
                "Camera %d gives %dx%d pictures (asked for %dx%d)",
                self.index,
                width,
                height,
                *self.requested_size,
            )
        if self.lock:
            self._locked_controls, self._controls_note = lock_controls(self._capture)
            self.controls_locked = self._controls_note is None
        else:
            self._controls_note = "controls left on automatic"
        self._settled = True
        log.info("Camera %d is ready: %s", self.index, self.description)

    def _lose(self, problem: str) -> None:
        """The camera has gone: close it, forget its pictures, try again later."""
        self._forget_camera()
        self._set_problem(problem)
        self._next_open_at = self._clock() + RETRY_SECONDS

    def _forget_camera(self) -> None:
        self._release()
        self._size = None
        with self._lock:
            self._latest = None
            self._returned_number = self._latest_number

    def _release(self) -> None:
        capture, self._capture = self._capture, None
        if capture is None:
            return
        # Hand the controls back to the camera, so a webcam isn't left locked
        # for the next app that uses it.
        unlock_controls(capture, self._locked_controls)
        self._locked_controls = []
        self.controls_locked = False
        self._controls_note = None
        self._settled = False
        try:
            capture.release()
        except cv2.error as error:
            log.warning("Camera %d: error while closing: %s", self.index, error)

    def _set_problem(self, problem: str | None) -> None:
        """Remember the problem, logging it once rather than every few seconds."""
        if problem != self._problem:
            if problem is not None:
                log.warning("%s", problem)
            elif self.session > 1:
                log.info("Camera %d is back", self.index)
        self._problem = problem


# --- Locking exposure, white balance and focus (SPEC.md V-2) ---


@dataclass
class Control:
    """An automatic camera control and the values that switch it off and on."""

    name: str
    prop: int
    manual: float
    automatic: float


# What OpenCV's CAP_PROP_AUTO_EXPOSURE means differs between backends:
# (manual, automatic). DirectShow takes 0 and 1. V4L2 takes the Linux values
# 1 (manual) and 3 (automatic). Others use OpenCV's older 0.25 and 0.75.
AUTO_EXPOSURE_VALUES = {"DSHOW": (0.0, 1.0), "V4L2": (1.0, 3.0)}


def camera_controls(backend: str) -> list[Control]:
    manual, automatic = AUTO_EXPOSURE_VALUES.get(backend, (0.25, 0.75))
    return [
        Control("exposure", cv2.CAP_PROP_AUTO_EXPOSURE, manual, automatic),
        Control("white balance", cv2.CAP_PROP_AUTO_WB, 0, 1),
        Control("focus", cv2.CAP_PROP_AUTOFOCUS, 0, 1),
    ]


def lock_controls(capture: Capture) -> tuple[list[Control], str | None]:
    """Switch off automatic exposure, white balance and focus, if the camera lets us.

    For each control: switch it to manual, and check the picture still looks
    the same. Many webcams, when switched to manual, jump to a stored setting
    instead of keeping the one they had settled on, and the picture goes dark
    or blue. Then the control goes back to automatic: a steady but wrong
    picture is worse than a slowly adjusting one. Focus can't be checked this
    way, so it's kept if the camera accepts it.

    Returns the controls that were locked, and None if all of them were, or a
    short note saying which weren't.
    """
    locked: list[Control] = []
    not_locked: list[str] = []
    for control in camera_controls(backend_name(capture)):
        before = average_colour(capture)
        if not capture.set(control.prop, control.manual):
            log.info("Camera controls: %s can't be switched to manual", control.name)
            not_locked.append(control.name)
            continue
        after = average_colour(capture)
        if control.name != "focus" and picture_changed(before, after):
            log.info("Camera controls: locking %s changed the picture, undoing", control.name)
            capture.set(control.prop, control.automatic)
            not_locked.append(control.name)
            continue
        locked.append(control)
    if not not_locked:
        log.info("Camera controls: exposure, white balance and focus locked")
        return locked, None
    return locked, f"{_join(not_locked)} left on automatic"


def unlock_controls(capture: Capture, controls: Iterable[Control]) -> None:
    """Switch locked controls back to automatic."""
    for control in controls:
        try:
            capture.set(control.prop, control.automatic)
        except cv2.error:
            pass  # the camera may already be gone


def average_colour(capture: Capture, frames: int = SETTLE_FRAMES) -> np.ndarray | None:
    """Read a few pictures (letting a change take effect) and average the last one's colour."""
    last = None
    for _ in range(frames):
        ok, frame = capture.read()
        if ok and frame is not None:
            last = frame
    if last is None:
        return None
    return last.reshape(-1, last.shape[-1]).mean(axis=0)


def picture_changed(before: np.ndarray | None, after: np.ndarray | None) -> bool:
    """True if the average colour moved noticeably, or we couldn't tell."""
    if before is None or after is None or before.shape != after.shape:
        return True
    return bool(np.abs(after - before).max() > PICTURE_CHANGE_LIMIT)


def backend_name(capture: Capture) -> str:
    try:
        return capture.getBackendName()
    except cv2.error:
        return "unknown backend"


def _join(names: list[str]) -> str:
    """["a", "b", "c"] -> "a, b and c"."""
    if len(names) == 1:
        return names[0]
    return ", ".join(names[:-1]) + " and " + names[-1]


# --- Listing cameras ---


def list_cameras(
    indices: Iterable[int] = range(6),
    size: tuple[int, int] = (1280, 720),
    open_capture: OpenCapture = open_camera,
) -> list[str]:
    """Try each camera number and describe what opens, one line each."""
    lines = []
    names = {camera["index"]: f" ({camera['name']})" for camera in connected_cameras()}
    # OpenCV prints a warning for every number with no camera. Quieten it.
    previous_level = cv2.utils.logging.getLogLevel()
    cv2.utils.logging.setLogLevel(cv2.utils.logging.LOG_LEVEL_ERROR)
    try:
        for index in indices:
            result = _probe(index, size, open_capture)
            lines.append(f"Camera {index}{names.get(index, '')}: {result}")
    finally:
        cv2.utils.logging.setLogLevel(previous_level)
    return lines


def _probe(index: int, size: tuple[int, int], open_capture: OpenCapture) -> str:
    try:
        capture = open_capture(index)
    except Exception as error:
        return f"error while opening ({error})"
    try:
        if not capture.isOpened():
            return "nothing found"
        capture.set(cv2.CAP_PROP_FRAME_WIDTH, size[0])
        capture.set(cv2.CAP_PROP_FRAME_HEIGHT, size[1])
        for _ in range(10):  # the first few reads can fail while it starts
            ok, frame = capture.read()
            if ok and frame is not None:
                return f"works, {frame.shape[1]}x{frame.shape[0]} ({backend_name(capture)})"
        return "opens, but sent no picture"
    finally:
        capture.release()
