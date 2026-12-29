"""The vision process: connects to the server and reports detections.

Each frame goes through the same steps:

    source -> active detector -> detections message

The source is a `FrameSource`: a camera (`camera.py`) or a video file. The
simulated floor is the exception: it has no frames and makes up detections
directly, so `pnpm dev` can show moving dots without a camera or a clip.

While something shows it (the camera view or the How it works tour), vision
also sends a small explain image a few times a second (see `explain.py`), with
the live image setting applied. While staff preview the camera on the panel, it
also sends the real picture, for them alone.
When staff ask for the tape corners, vision looks for them in the next frame
(see `corners.py`).

Vision has no opinions (SPEC.md section 5). It reports what it sees in
normalized image coordinates and answers commands. It knows nothing about
the floor or the game.
"""

import asyncio
import json
import logging
import time
from collections.abc import Sequence
from dataclasses import asdict

import numpy as np
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed

from vision import CONTRACT_VERSION
from vision.camera import CameraSource, connected_cameras
from vision.contract import ContractError, default_settings, validate
from vision.corners import TapeMark, find_corners
from vision.detectors import DEFAULT_DETECTOR, create_detectors
from vision.explain import encode_jpeg, explain_image
from vision.simulated import SimulatedFloor
from vision.sources import FrameSource

log = logging.getLogger("vision")

# Frame size reported for simulated detections, as if from a 720p camera.
SIMULATED_FRAME = [1280, 720]
SIMULATED_DETECTOR = "simulated"
STATUS_EVERY_SECONDS = 1.0
# How long to wait for a frame to look for corners in before giving up.
CORNERS_WAIT_SECONDS = 3.0
# How often to check that the camera driver is still answering.
HUNG_CHECK_SECONDS = 1.0
# How often to look for cameras plugged in or out, for the panel's list.
LIST_CAMERAS_EVERY_SECONDS = 10.0
# How long to wait for the server to say which camera staff chose, before
# opening the one vision was started with.
SETTINGS_WAIT_SECONDS = 5.0


class VisionApp:
    """Holds vision's state and builds the messages it sends."""

    def __init__(
        self,
        source: FrameSource | SimulatedFloor,
        rate: float,
        detector: str = DEFAULT_DETECTOR,
    ) -> None:
        self.source = source
        self.rate = rate
        self.explain_view = False
        self.preview = False
        # Exhibit settings (SPEC.md S-3). Defaults until the server sends its own.
        self.settings = default_settings()
        if isinstance(source, SimulatedFloor):
            # Simulated people come with their own detections, so no detectors run.
            self.detectors = {}
            self.detector = SIMULATED_DETECTOR
        else:
            self.detectors = create_detectors(self.settings)
            self.detector = detector if detector in self.detectors else DEFAULT_DETECTOR
        self.detector_problem: str | None = None
        # The cameras plugged in, for staff to choose from. None if not using a camera.
        self.cameras: list[dict] | None = None
        self._sent_times: list[float] = []
        # The latest frame and what was found in it, kept in memory only while
        # explain or preview images are on, for the next of them (PR-2).
        self._latest_frame: np.ndarray | None = None
        self._latest_detections: list[dict] = []
        self._latest_frame_size: list[int] = SIMULATED_FRAME
        # For each kind of picture, when the next is due and what went wrong last.
        self._next_picture_at = {"explain_frame": 0.0, "preview_frame": 0.0}
        self._picture_problem: str | None = None
        # When staff asked for the tape corners, and the frame to look in.
        self._corners_requested_at: float | None = None
        self._corners_frame: np.ndarray | None = None
        self._session = 0 if isinstance(source, SimulatedFloor) else source.session

    def next_detections(self, now: float) -> dict | None:
        """Process one frame and build a detections message (SPEC.md C-3).

        Returns None when there is no frame to report on, for example when the
        video file is missing, and while the detector is still learning the
        empty floor. Status says why.
        """
        learning = False
        if isinstance(self.source, SimulatedFloor):
            frame = None
            frame_size = SIMULATED_FRAME
            found = self.source.step(1 / self.rate)
        else:
            frame = self.source.read()
            if frame is None:
                return None
            self._check_for_fresh_start()
            if self._corners_requested_at is not None:
                self._corners_frame = frame
            frame_size = [frame.shape[1], frame.shape[0]]
            # Before and after: this frame can finish the learning, or start it again.
            detector = self.detectors[self.detector]
            learning = detector.learning
            found = self._detect(frame)
            if found is None:
                return None
            learning = learning or detector.learning
        if self.explain_view or self.preview:
            self._latest_frame = frame
            self._latest_detections = found
            self._latest_frame_size = frame_size
        if learning:
            return None  # we don't know who is there, which isn't the same as nobody
        self._sent_times = [t for t in self._sent_times if now - t < 1.0] + [now]
        return message(
            "detections",
            t=now,
            detector=self.detector,
            frame=frame_size,
            detections=found,
        )

    def next_explain_frame(self, now: float) -> dict | None:
        """Build an explain_frame message if one is due (SPEC.md C-4a).

        Only while explain images are on, at most `explain_rate` times a
        second. The live image setting (PR-4) is applied before encoding.

        The simulated source has no camera, so its explain image is just the
        markers on a plain background.
        """
        if not self.explain_view:
            return None
        return self._next_picture("explain_frame", self.settings["live_image"], now)

    def next_preview_frame(self, now: float) -> dict | None:
        """Build a preview_frame message if one is due (SPEC.md P-14).

        Always the real camera picture, whatever visitors may see: staff need it
        to line up the camera and the tape. The server gives it to nobody but
        panels that have logged in and asked.
        """
        if not self.preview:
            return None
        return self._next_picture("preview_frame", "raw", now)

    def _next_picture(self, kind: str, live_image: str, now: float) -> dict | None:
        if now < self._next_picture_at[kind]:
            return None
        if self._latest_frame is None and not isinstance(self.source, SimulatedFloor):
            return None  # no frame yet
        interval = 1 / self.settings["explain_rate"]
        # Schedule against the clock so the rate doesn't drift, but after a
        # pause (or the first time) start afresh rather than catch up.
        self._next_picture_at[kind] += interval
        if self._next_picture_at[kind] <= now:
            self._next_picture_at[kind] = now + interval
        try:
            built = self._picture_message(kind, live_image, now)
        # Catch everything: pictures must never stop detection.
        except Exception as error:
            problem = f"Could not build an explain image: {error}"
            if problem != self._picture_problem:
                log.exception("%s", problem)
            self._picture_problem = problem
            return None
        self._picture_problem = None
        return built

    def _picture_message(self, kind: str, live_image: str, now: float) -> dict:
        frame = self._latest_frame
        mask = None
        if frame is not None:
            mask = self.detectors[self.detector].explain(frame, self._latest_detections)
        image = explain_image(
            live_image,
            (self._latest_frame_size[0], self._latest_frame_size[1]),
            self._latest_detections,
            frame=frame,
            mask=mask,
        )
        height, width = image.shape[:2]
        return message(
            kind,
            t=now,
            detector=self.detector,
            frame=[width, height],
            format="jpeg",
            image=encode_jpeg(image),
        )

    def set_explain_view(self, enabled: bool) -> None:
        """Turn explain frames on or off."""
        self.explain_view = enabled
        self._next_picture_at["explain_frame"] = 0.0
        self._forget_unused_frame()

    def set_preview(self, enabled: bool) -> None:
        """Turn preview frames, for staff, on or off."""
        self.preview = enabled
        self._next_picture_at["preview_frame"] = 0.0
        self._forget_unused_frame()

    def _forget_unused_frame(self) -> None:
        """Once no pictures are wanted, don't keep the latest frame (PR-2)."""
        if not self.explain_view and not self.preview:
            self._latest_frame = None
            self._latest_detections = []

    def _check_for_fresh_start(self) -> None:
        """If the source started afresh (a camera plugged back in), re-learn.

        The camera may have been moved, or the room changed, while it was
        unplugged, so what detectors learned before may be wrong.
        """
        assert not isinstance(self.source, SimulatedFloor)
        if self.source.session == self._session:
            return
        self._session = self.source.session
        log.info("%s started afresh, re-learning the empty floor", self.source.description)
        for detector in self.detectors.values():
            detector.relearn()

    def request_corners(self, now: float) -> dict | None:
        """Staff asked for the tape corners (SPEC.md V-7).

        Answers straight away if there's no picture to look in. Otherwise the
        corners are found in the next frame, by `next_corners_result`.
        """
        if isinstance(self.source, SimulatedFloor):
            return corners_message(
                now, None, "The simulated source has no camera image to find corners in."
            )
        if self.source.problem is not None:
            return corners_message(
                now, None, f"No camera picture to look in. {self.source.problem}"
            )
        self._corners_requested_at = now
        self._corners_frame = None
        return None

    def next_corners_result(self, now: float) -> dict | None:
        """The corners_result message, once there's a frame to look in."""
        if self._corners_requested_at is None:
            return None
        frame = self._corners_frame
        marks: list[TapeMark] = []
        if frame is None:
            if now - self._corners_requested_at < CORNERS_WAIT_SECONDS:
                return None  # keep waiting for a frame
            found, reason = None, "No camera picture arrived to look for corners in."
        else:
            try:
                result = find_corners(frame, self.settings["tape_color"])
                found, reason, marks = result.corners, result.message, result.marks
            # Catch everything: a corner-finding bug must not stop detection.
            except Exception as error:
                log.exception("Finding corners failed")
                found, reason = None, f"Finding corners failed: {error}"
        self._corners_requested_at = None
        self._corners_frame = None  # don't keep the frame any longer than needed
        if found is not None:
            log.info("Found the tape corners: %s. %s", found, reason or "All four are clear.")
        else:
            log.info("No tape corners: %s Tape seen: %s", reason, describe_marks(marks))
        return corners_message(now, found, reason, marks)

    def _detect(self, frame: np.ndarray) -> list[dict] | None:
        """Run the active detector. A detector error is reported, never fatal."""
        try:
            found = self.detectors[self.detector].detect(frame)
        # Catch everything: nobody is watching, so one bad frame must not stop vision.
        except Exception as error:
            problem = f"Detector {self.detector} failed: {error}"
            if problem != self.detector_problem:
                log.exception("%s", problem)
            self.detector_problem = problem
            return None
        self.detector_problem = None
        return found

    def status(self, now: float) -> dict:
        """Build a status heartbeat (SPEC.md P-5)."""
        controls_locked = None
        if isinstance(self.source, SimulatedFloor):
            problem = None
            summary = "Simulated people, no camera"
            delivering = False
        else:
            controls_locked = self.source.controls_locked
            problem = self.source.problem or self.detector_problem
            summary = f"{self.source.description}, detector {self.detector}"
            note = self.detectors[self.detector].status_note()
            if note:
                summary += f": {note}"
            delivering = self.source.problem is None
        # Only count messages sent in the last second, in case sending stopped.
        recent = [t for t in self._sent_times if now - t < 1.0]
        camera_fields = {}
        if controls_locked is not None:  # only cameras have controls
            camera_fields["camera_controls_locked"] = controls_locked
        if isinstance(self.source, CameraSource):
            learning = self.detectors[self.detector].learning
            camera_fields["camera_starting"] = problem is None and (
                self.source.starting or learning
            )
        if self.cameras is not None:
            camera_fields["cameras"] = self.cameras
        return message(
            "status",
            t=now,
            component="vision",
            ok=problem is None,
            message=problem or summary,
            camera_connected=delivering,
            **camera_fields,
            detector=self.detector,
            detectors=list(self.detectors) or [self.detector],
            detection_rate=float(len(recent)),
        )

    def switch_detector(self, name: str) -> None:
        """Make another registered detector the active one (SPEC.md V-6)."""
        if name == self.detector:
            return
        if name not in self.detectors:
            log.warning("Detector %r is not available, keeping %r", name, self.detector)
            return
        log.info("Switching detector from %r to %r", self.detector, name)
        self.detector = name
        self.detector_problem = None

    def relearn_background(self) -> None:
        """Ask the active detector to learn the empty floor again (SPEC.md V-5)."""
        if isinstance(self.source, SimulatedFloor):
            log.info("Nothing to re-learn: simulated people have no background")
        elif self.detectors[self.detector].relearn():
            log.info("Detector %r is re-learning the empty floor", self.detector)
        else:
            log.info("Detector %r learns nothing, so there is nothing to re-learn", self.detector)

    def apply_settings(self, settings: dict) -> None:
        """Keep the new exhibit settings and pass them to every detector."""
        self.settings = settings
        if isinstance(self.source, CameraSource):
            self.source.choose(settings["camera"])
            self.source.start()  # it waited for this, the first time
        for detector in self.detectors.values():
            detector.apply_settings(settings)

    def handle(self, incoming: dict, now: float) -> dict | None:
        """React to a command from the server. Returns a reply to send, if any."""
        kind = incoming["type"]
        if kind == "set_explain_view":
            self.set_explain_view(incoming["enabled"])
        elif kind == "set_preview":
            self.set_preview(incoming["enabled"])
        elif kind == "request_corners":
            return self.request_corners(now)
        elif kind == "set_detector":
            self.switch_detector(incoming["detector"])
        elif kind == "relearn_background":
            self.relearn_background()
        elif kind == "settings":
            self.apply_settings(incoming["settings"])
        elif kind == "error":
            log.warning("Server rejected a message from vision: %s", incoming["message"])
        return None


def message(kind: str, **fields: object) -> dict:
    """Build a contract message and check it before it leaves vision."""
    built = {"v": CONTRACT_VERSION, "type": kind, **fields}
    validate(built)
    return built


def corners_message(
    now: float, corners: list | None, reason: str | None, marks: Sequence[TapeMark] = ()
) -> dict:
    """A corners_result message: the corners, or None, any message for staff and the tape seen."""
    seen = {"marks": [asdict(mark) for mark in marks]} if marks else {}
    if corners is None:
        reason = reason or "No corners found."
    why = {"message": reason} if reason else {}
    return message("corners_result", t=now, corners=corners, **why, **seen)


def describe_marks(marks: Sequence[TapeMark]) -> str:
    """The tape seen, for the log: "corner at 12%, 10%; small at 88%, 9%"."""
    return "; ".join(f"{m.kind} at {m.x:.0%}, {m.y:.0%}" for m in marks) or "none"


class CameraHung(Exception):
    """The camera driver stopped answering. Only a fresh process can recover."""


async def run(app: VisionApp, server_url: str) -> None:
    """Connect to the server and keep reporting. Reconnects forever (SPEC.md C-1).

    Only returns by raising `CameraHung`.
    """
    reporting = asyncio.create_task(_report(app, server_url))
    started = time.monotonic()
    try:
        # Watched from here, not from the connection, so it works with the server down too.
        while not reporting.done():
            if (
                isinstance(app.source, CameraSource)
                and time.monotonic() - started > SETTINGS_WAIT_SECONDS
            ):
                app.source.start()  # does nothing if it's already started
            if getattr(app.source, "hung", False):
                raise CameraHung(f"{app.source.description} has stopped answering")
            await asyncio.wait([reporting], timeout=HUNG_CHECK_SECONDS)
        await reporting
    finally:
        reporting.cancel()


async def _report(app: VisionApp, server_url: str) -> None:
    # Iterating over connect() reconnects automatically, with backoff.
    async for connection in connect(server_url, open_timeout=5):
        log.info("Connected to %s", server_url)
        try:
            await _talk(app, connection)
        # except* because the error comes from inside a TaskGroup (see _talk).
        except* ConnectionClosed:
            log.warning("Lost connection to server, reconnecting")


async def _talk(app: VisionApp, connection: ClientConnection) -> None:
    await connection.send(json.dumps(message("hello", component="vision")))
    async with asyncio.TaskGroup() as tasks:
        tasks.create_task(_send_detections(app, connection))
        tasks.create_task(_send_status(app, connection))
        tasks.create_task(_receive(app, connection))
        if isinstance(app.source, CameraSource):
            tasks.create_task(_list_cameras(app))


async def _send_detections(app: VisionApp, connection: ClientConnection) -> None:
    # Schedule each frame against the clock rather than sleeping a fixed time
    # after each send, so small delays (and coarse Windows timers) don't add up
    # and lower the rate.
    next_frame = time.monotonic()
    while True:
        detections = app.next_detections(time.time())
        if detections is not None:
            await connection.send(json.dumps(detections))
        explain = app.next_explain_frame(time.time())
        if explain is not None:
            await connection.send(json.dumps(explain))
        preview = app.next_preview_frame(time.time())
        if preview is not None:
            await connection.send(json.dumps(preview))
        corners = app.next_corners_result(time.time())
        if corners is not None:
            await connection.send(json.dumps(corners))
        next_frame += 1 / app.rate
        await asyncio.sleep(max(0.0, next_frame - time.monotonic()))


async def _send_status(app: VisionApp, connection: ClientConnection) -> None:
    while True:
        await connection.send(json.dumps(app.status(time.time())))
        await asyncio.sleep(STATUS_EVERY_SECONDS)


async def _list_cameras(app: VisionApp) -> None:
    """Keep the list of cameras fresh. In a thread, so a slow driver holds nothing up."""
    while True:
        app.cameras = await asyncio.to_thread(connected_cameras)
        await asyncio.sleep(LIST_CAMERAS_EVERY_SECONDS)


async def _receive(app: VisionApp, connection: ClientConnection) -> None:
    async for text in connection:
        try:
            incoming = json.loads(text)
            validate(incoming)
        except (json.JSONDecodeError, ContractError) as error:
            # Bad input must never crash vision (AGENTS.md): log and drop it.
            log.warning("Dropped message from server: %s", error)
            continue
        reply = app.handle(incoming, time.time())
        if reply is not None:
            await connection.send(json.dumps(reply))
        # Say what changed straight away, so staff see it on the panel.
        await connection.send(json.dumps(app.status(time.time())))
