"""The vision process: connects to the server and reports detections.

Each frame goes through the same steps:

    source -> active detector -> detections message

The source is a `FrameSource` (a video file now, the camera in #11). The
simulated floor is the exception: it has no frames and makes up detections
directly, so `pnpm dev` can show moving dots without a camera or a clip.

Vision has no opinions (SPEC.md section 5). It reports what it sees in
normalized image coordinates and answers commands. It knows nothing about
the floor or the game.
"""

import asyncio
import json
import logging
import time

import numpy as np
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed

from vision import CONTRACT_VERSION
from vision.contract import ContractError, default_settings, validate
from vision.detectors import DEFAULT_DETECTOR, create_detectors
from vision.simulated import SimulatedFloor
from vision.sources import FrameSource

log = logging.getLogger("vision")

# Frame size reported for simulated detections, as if from a 720p camera.
SIMULATED_FRAME = [1280, 720]
SIMULATED_DETECTOR = "simulated"
STATUS_EVERY_SECONDS = 1.0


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
        self._sent_times: list[float] = []

    def next_detections(self, now: float) -> dict | None:
        """Process one frame and build a detections message (SPEC.md C-3).

        Returns None when there is no frame to report on, for example when the
        video file is missing. Status says why.
        """
        if isinstance(self.source, SimulatedFloor):
            frame_size = SIMULATED_FRAME
            found = self.source.step(1 / self.rate)
        else:
            frame = self.source.read()
            if frame is None:
                return None
            frame_size = [frame.shape[1], frame.shape[0]]
            found = self._detect(frame)
            if found is None:
                return None
        self._sent_times = [t for t in self._sent_times if now - t < 1.0] + [now]
        return message(
            "detections",
            t=now,
            detector=self.detector,
            frame=frame_size,
            detections=found,
        )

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
        if isinstance(self.source, SimulatedFloor):
            problem = None
            summary = "Simulated people, no camera"
            delivering = False
        else:
            problem = self.source.problem or self.detector_problem
            summary = f"{self.source.description}, detector {self.detector}"
            delivering = self.source.problem is None
        # Only count messages sent in the last second, in case sending stopped.
        recent = [t for t in self._sent_times if now - t < 1.0]
        return message(
            "status",
            t=now,
            component="vision",
            ok=problem is None,
            message=problem or summary,
            camera_connected=delivering,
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

    def apply_settings(self, settings: dict) -> None:
        """Keep the new exhibit settings and pass them to every detector."""
        self.settings = settings
        for detector in self.detectors.values():
            detector.apply_settings(settings)

    def handle(self, incoming: dict, now: float) -> dict | None:
        """React to a command from the server. Returns a reply to send, if any."""
        kind = incoming["type"]
        if kind == "set_explain_view":
            self.explain_view = incoming["enabled"]
        elif kind == "request_corners":
            return message("corners_result", t=now, corners=None, message=self._no_corners())
        elif kind == "set_detector":
            self.switch_detector(incoming["detector"])
        elif kind == "relearn_background":
            log.info("Nothing to re-learn: no detector here learns a background yet")
        elif kind == "settings":
            self.apply_settings(incoming["settings"])
        elif kind == "error":
            log.warning("Server rejected a message from vision: %s", incoming["message"])
        return None

    def _no_corners(self) -> str:
        if isinstance(self.source, SimulatedFloor):
            return "The simulated source has no camera image to find corners in."
        return "Finding tape corners is not available yet."


def message(kind: str, **fields: object) -> dict:
    """Build a contract message and check it before it leaves vision."""
    built = {"v": CONTRACT_VERSION, "type": kind, **fields}
    validate(built)
    return built


async def run(app: VisionApp, server_url: str) -> None:
    """Connect to the server and keep reporting. Reconnects forever (SPEC.md C-1)."""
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


async def _send_detections(app: VisionApp, connection: ClientConnection) -> None:
    # Schedule each frame against the clock rather than sleeping a fixed time
    # after each send, so small delays (and coarse Windows timers) don't add up
    # and lower the rate.
    next_frame = time.monotonic()
    while True:
        detections = app.next_detections(time.time())
        if detections is not None:
            await connection.send(json.dumps(detections))
        next_frame += 1 / app.rate
        await asyncio.sleep(max(0.0, next_frame - time.monotonic()))


async def _send_status(app: VisionApp, connection: ClientConnection) -> None:
    while True:
        await connection.send(json.dumps(app.status(time.time())))
        await asyncio.sleep(STATUS_EVERY_SECONDS)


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
