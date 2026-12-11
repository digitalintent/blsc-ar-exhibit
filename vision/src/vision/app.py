"""The vision process: connects to the server and reports detections.

WALKING SKELETON: the only source is simulated people. The camera source
(V-1), video file source (V-8) and real detectors (V-3, V-4) plug in here.

Vision has no opinions (SPEC.md section 5). It reports what it sees in
normalized image coordinates and answers commands. It knows nothing about
the floor or the game.
"""

import asyncio
import json
import logging
import time

from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed

from vision import CONTRACT_VERSION
from vision.contract import ContractError, default_settings, validate
from vision.simulated import SimulatedFloor

log = logging.getLogger("vision")

# Frame size reported for simulated detections, as if from a 720p camera.
SIMULATED_FRAME = [1280, 720]
STATUS_EVERY_SECONDS = 1.0


class VisionApp:
    """Holds vision's state and builds the messages it sends."""

    def __init__(self, floor: SimulatedFloor, rate: float) -> None:
        self.floor = floor
        self.rate = rate
        self.detector = "simulated"
        self.explain_view = False
        # Exhibit settings (SPEC.md S-3). Defaults until the server sends its own.
        self.settings = default_settings()
        self._sent_times: list[float] = []

    def next_detections(self, now: float) -> dict:
        """Advance one frame and build a detections message (SPEC.md C-3)."""
        self._sent_times = [t for t in self._sent_times if now - t < 1.0] + [now]
        return message(
            "detections",
            t=now,
            detector=self.detector,
            frame=SIMULATED_FRAME,
            detections=self.floor.step(1 / self.rate),
        )

    def status(self, now: float) -> dict:
        """Build a status heartbeat (SPEC.md P-5)."""
        return message(
            "status",
            t=now,
            component="vision",
            ok=True,
            message="Simulated people, no camera",
            camera_connected=False,
            detector=self.detector,
            detectors=[self.detector],
            detection_rate=float(len(self._sent_times)),
        )

    def handle(self, incoming: dict, now: float) -> dict | None:
        """React to a command from the server. Returns a reply to send, if any."""
        kind = incoming["type"]
        if kind == "set_explain_view":
            self.explain_view = incoming["enabled"]
        elif kind == "request_corners":
            return message(
                "corners_result",
                t=now,
                corners=None,
                message="The simulated source has no camera image to find corners in.",
            )
        elif kind == "set_detector" and incoming["detector"] != self.detector:
            log.warning("Detector %r is not available yet", incoming["detector"])
        elif kind == "relearn_background":
            log.info("Nothing to re-learn: the simulated source has no background")
        elif kind == "settings":
            self.settings = incoming["settings"]
        elif kind == "error":
            log.warning("Server rejected a message from vision: %s", incoming["message"])
        return None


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
        await connection.send(json.dumps(app.next_detections(time.time())))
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
