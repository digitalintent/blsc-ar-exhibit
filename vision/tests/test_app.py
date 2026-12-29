import asyncio
import base64
import json
import random

import cv2
import numpy as np
import pytest
from test_explain import shirt_pixels, textured_person_frame
from websockets.asyncio.server import serve

from vision.app import VisionApp, run
from vision.contract import default_settings, is_valid
from vision.detectors import DEFAULT_DETECTOR, Detector, detector_names
from vision.detectors.background import LEARN_FRAMES
from vision.simulated import SimulatedFloor
from vision.sources import VideoFileSource
from vision.synthetic import floor_frame


def make_app(people: int = 3) -> VisionApp:
    return VisionApp(SimulatedFloor(people, random.Random(42)), rate=30)


def test_simulated_people_stay_inside_the_image() -> None:
    floor = SimulatedFloor(10, random.Random(1))
    for _ in range(2000):
        for detection in floor.step(1 / 30):
            assert 0 <= detection["x"] <= 1
            assert 0 <= detection["y"] <= 1


def test_detections_and_status_match_the_contract() -> None:
    app = make_app()
    detections = app.next_detections(now=100.0)
    assert is_valid(detections)
    assert len(detections["detections"]) == 3
    status = app.status(now=100.0)
    assert is_valid(status)
    assert status["detection_rate"] == 1.0


def test_request_corners_gets_a_valid_answer() -> None:
    reply = make_app().handle({"v": 0, "type": "request_corners"}, now=1.0)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is None


def test_explain_view_follows_the_command() -> None:
    app = make_app()
    app.handle({"v": 0, "type": "set_explain_view", "enabled": True}, now=1.0)
    assert app.explain_view is True


def test_settings_start_as_defaults_and_follow_the_server() -> None:
    app = make_app()
    assert app.settings == default_settings()
    changed = {**default_settings(), "live_image": "hidden"}
    app.handle({"v": 0, "type": "settings", "settings": changed}, now=1.0)
    assert app.settings["live_image"] == "hidden"


def test_connects_says_hello_and_sends_detections() -> None:
    """End to end against a stand-in server: hello first, then valid detections."""
    received: list[dict] = []

    async def scenario() -> None:
        async def handler(connection):  # stand-in for the real server
            await connection.send("not json")  # vision must survive bad input
            async for text in connection:
                received.append(json.loads(text))

        async with serve(handler, "127.0.0.1", 0) as server:
            port = server.sockets[0].getsockname()[1]
            task = asyncio.create_task(run(make_app(), f"ws://127.0.0.1:{port}"))
            for _ in range(200):
                if any(m["type"] == "detections" for m in received):
                    break
                await asyncio.sleep(0.01)
            task.cancel()

    asyncio.run(scenario())

    assert received[0] == {"v": 0, "type": "hello", "component": "vision"}
    detections = [m for m in received if m["type"] == "detections"]
    assert detections and all(is_valid(m) for m in detections)


def test_reconnects_after_the_server_drops_it() -> None:
    """SPEC.md C-1: reconnect automatically, with nobody watching."""
    hellos = 0

    async def scenario() -> None:
        async def handler(connection):
            nonlocal hellos
            first = json.loads(await connection.recv())
            if first["type"] == "hello":
                hellos += 1
            if hellos == 1:
                await connection.close()  # drop vision's first connection
                return
            async for _ in connection:
                pass

        async with serve(handler, "127.0.0.1", 0) as server:
            port = server.sockets[0].getsockname()[1]
            task = asyncio.create_task(run(make_app(), f"ws://127.0.0.1:{port}"))
            for _ in range(300):
                if hellos >= 2:
                    break
                await asyncio.sleep(0.01)
            task.cancel()

    asyncio.run(scenario())
    assert hellos == 2


# --- The frame path: source -> active detector -> detections message ---

PEOPLE = [(0.25, 0.4), (0.7, 0.6)]


class BrokenDetector(Detector):
    """A detector that fails on every frame, to check vision survives it."""

    name = "broken"

    def detect(self, frame):
        raise RuntimeError("something went wrong")

    def explain(self, frame, detections):
        return frame


def make_file_app(make_clip) -> VisionApp:
    """Vision playing a clip: an empty floor to learn from, then people walk on."""
    empty = [floor_frame() for _ in range(LEARN_FRAMES)]
    clip = make_clip(empty + [floor_frame(people=PEOPLE) for _ in range(3)])
    return VisionApp(VideoFileSource(clip), rate=30)


def test_simulated_status_is_unchanged() -> None:
    status = make_app().status(now=1.0)
    assert status["ok"] is True
    assert status["detector"] == "simulated"
    assert status["detectors"] == ["simulated"]
    assert status["camera_connected"] is False


def test_file_source_runs_the_detector_end_to_end(make_clip) -> None:
    app = make_file_app(make_clip)
    for index in range(LEARN_FRAMES + 3):
        sent = app.next_detections(now=5.0)
        if index < LEARN_FRAMES:
            assert sent is None, "still learning, so it can't say who is there"
            continue
        assert sent is not None and is_valid(sent)
        assert sent["detector"] == DEFAULT_DETECTOR == "background"
        assert sent["frame"] == [640, 480]
        found = sorted((d["x"], d["y"]) for d in sent["detections"])
        assert len(found) == len(PEOPLE)
        for (x, y), (ex, ey) in zip(found, sorted(PEOPLE), strict=True):
            assert abs(x - ex) < 0.01 and abs(y - ey) < 0.01
    # The clip loops back to the empty floor.
    assert app.next_detections(now=6.0)["detections"] == []


def test_status_lists_the_registered_detectors(make_clip) -> None:
    status = make_file_app(make_clip).status(now=1.0)
    assert is_valid(status)
    assert status["ok"] is True
    assert status["camera_connected"] is True
    assert status["detectors"] == detector_names()
    assert status["detector"] == DEFAULT_DETECTOR


def test_missing_file_reports_not_ok_and_sends_nothing(tmp_path) -> None:
    app = VisionApp(VideoFileSource(tmp_path / "missing.mp4"), rate=30)
    assert app.next_detections(now=1.0) is None
    status = app.status(now=1.0)
    assert is_valid(status)
    assert status["ok"] is False
    assert "not found" in status["message"]
    assert status["camera_connected"] is False
    assert status["detection_rate"] == 0.0


def test_missing_file_keeps_vision_connected_and_reporting(tmp_path) -> None:
    """Against a stand-in server: status says what's wrong, and vision keeps running."""
    received: list[dict] = []

    async def scenario() -> None:
        async def handler(connection):
            async for text in connection:
                received.append(json.loads(text))

        async with serve(handler, "127.0.0.1", 0) as server:
            port = server.sockets[0].getsockname()[1]
            app = VisionApp(VideoFileSource(tmp_path / "missing.mp4"), rate=30)
            task = asyncio.create_task(run(app, f"ws://127.0.0.1:{port}"))
            for _ in range(200):
                if any(m["type"] == "status" for m in received):
                    break
                await asyncio.sleep(0.01)
            await asyncio.sleep(0.1)  # time for a few frame attempts
            assert not task.done(), "vision stopped"
            task.cancel()

    asyncio.run(scenario())
    statuses = [m for m in received if m["type"] == "status"]
    assert statuses and statuses[0]["ok"] is False
    assert not any(m["type"] == "detections" for m in received)


def test_status_follows_a_command_at_once(make_clip) -> None:
    """The panel shows a detector switch straight away, not at the next heartbeat."""
    received: list[dict] = []

    async def scenario() -> None:
        async def handler(connection):
            async for text in connection:
                received.append(json.loads(text))
                if len(received) == 1:  # vision's hello
                    command = {"v": 0, "type": "set_detector", "detector": "dark_blobs"}
                    await connection.send(json.dumps(command))

        async with serve(handler, "127.0.0.1", 0) as server:
            port = server.sockets[0].getsockname()[1]
            task = asyncio.create_task(run(make_file_app(make_clip), f"ws://127.0.0.1:{port}"))
            await asyncio.sleep(0.6)  # less than one heartbeat
            task.cancel()

    asyncio.run(scenario())
    statuses = [m for m in received if m["type"] == "status"]
    assert statuses[-1]["detector"] == "dark_blobs"


def test_set_detector_switches_between_registered_detectors(make_clip) -> None:
    app = make_file_app(make_clip)
    app.detectors["broken"] = BrokenDetector(app.settings)
    app.handle({"v": 0, "type": "set_detector", "detector": "broken"}, now=1.0)
    assert app.detector == "broken"
    app.handle({"v": 0, "type": "set_detector", "detector": DEFAULT_DETECTOR}, now=1.0)
    assert app.detector == DEFAULT_DETECTOR


def test_unknown_detector_is_ignored(make_clip) -> None:
    app = make_file_app(make_clip)
    app.handle({"v": 0, "type": "set_detector", "detector": "no_such_detector"}, now=1.0)
    assert app.detector == DEFAULT_DETECTOR
    assert app.status(now=1.0)["ok"] is True


def test_set_detector_is_ignored_by_the_simulated_source() -> None:
    app = make_app()
    app.handle({"v": 0, "type": "set_detector", "detector": DEFAULT_DETECTOR}, now=1.0)
    assert app.detector == "simulated"
    assert is_valid(app.next_detections(now=1.0))


def test_a_failing_detector_is_reported_not_fatal(make_clip) -> None:
    app = make_file_app(make_clip)
    app.detectors["broken"] = BrokenDetector(app.settings)
    app.switch_detector("broken")
    assert app.next_detections(now=1.0) is None
    status = app.status(now=1.0)
    assert status["ok"] is False and "broken" in status["message"]
    # Switching back recovers.
    app.switch_detector(DEFAULT_DETECTOR)
    for _ in range(LEARN_FRAMES):
        app.next_detections(now=2.0)
    assert app.next_detections(now=2.0) is not None
    assert app.status(now=2.0)["ok"] is True


def test_detectors_receive_new_settings(make_clip) -> None:
    app = make_file_app(make_clip)
    changed = {**default_settings(), "explain_rate": 2}
    app.handle({"v": 0, "type": "settings", "settings": changed}, now=1.0)
    assert all(d.settings["explain_rate"] == 2 for d in app.detectors.values())


def test_request_corners_with_a_file_source_looks_in_the_next_frame(make_clip) -> None:
    app = make_file_app(make_clip)
    assert app.handle({"v": 0, "type": "request_corners"}, now=1.0) is None
    app.next_detections(now=1.0)
    reply = app.next_corners_result(now=1.0)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is None, "the clip has no tape"
    assert app.next_corners_result(now=1.1) is None, "one answer per request"


# --- Background learning, re-learning and switching (V-4, V-5, V-6) ---


class FakeSource:
    """A frame source that plays frames from a list, all in memory."""

    description = "Test frames"
    problem = None
    session = 1
    controls_locked = None

    def __init__(self, frames: list) -> None:
        self.frames = frames
        self.index = 0

    @property
    def frame_size(self):
        return None

    def read(self):
        frame = self.frames[self.index % len(self.frames)]
        self.index += 1
        return frame

    def close(self) -> None:
        pass


def learned_app(people=PEOPLE, frames: list | None = None) -> VisionApp:
    """Vision that has learned an empty floor and now sees `people` (or `frames`)."""
    source = FakeSource([floor_frame(noise=3, seed=seed) for seed in range(LEARN_FRAMES)])
    app = VisionApp(source, rate=30)
    for _ in range(LEARN_FRAMES):
        app.next_detections(now=0.0)
    source.frames = frames or [floor_frame(people=people)]
    source.index = 0
    return app


def with_settings(**changes) -> dict:
    return {"v": 0, "type": "settings", "settings": {**default_settings(), **changes}}


def test_status_says_when_the_background_is_being_learned() -> None:
    app = VisionApp(FakeSource([floor_frame()]), rate=30)
    status = app.status(now=1.0)
    assert status["ok"] is True and "learning the empty floor" in status["message"]
    for _ in range(LEARN_FRAMES):
        app.next_detections(now=1.0)
    assert "learning" not in app.status(now=2.0)["message"]


def test_relearn_background_command_relearns(caplog) -> None:
    app = learned_app()
    assert len(app.next_detections(now=1.0)["detections"]) == len(PEOPLE)
    with caplog.at_level("INFO", logger="vision"):
        app.handle({"v": 0, "type": "relearn_background"}, now=1.0)
    assert "re-learning" in caplog.text
    assert "learning the empty floor" in app.status(now=1.0)["message"]
    # Not an empty list: the game would take it as everyone having left.
    assert app.next_detections(now=1.0) is None


def test_relearn_with_a_detector_that_learns_nothing_is_logged(caplog) -> None:
    app = learned_app()
    app.handle({"v": 0, "type": "set_detector", "detector": "dark_blobs"}, now=1.0)
    with caplog.at_level("INFO", logger="vision"):
        app.handle({"v": 0, "type": "relearn_background"}, now=1.0)
    assert "nothing to re-learn" in caplog.text
    # The background detector was not told to forget.
    app.handle({"v": 0, "type": "set_detector", "detector": "background"}, now=1.0)
    assert len(app.next_detections(now=1.0)["detections"]) == len(PEOPLE)


def test_relearn_with_simulated_people_is_logged(caplog) -> None:
    with caplog.at_level("INFO", logger="vision"):
        make_app().handle({"v": 0, "type": "relearn_background"}, now=1.0)
    assert "Nothing to re-learn" in caplog.text


def test_switching_to_and_from_background_keeps_what_it_learned() -> None:
    app = learned_app()
    assert "background" in app.status(now=1.0)["detectors"]
    for name in ["dark_blobs", "background", "dark_blobs", "background"]:
        app.handle({"v": 0, "type": "set_detector", "detector": name}, now=1.0)
        sent = app.next_detections(now=1.0)
        assert sent["detector"] == name
        assert len(sent["detections"]) == len(PEOPLE)


def test_bad_frames_never_crash_vision() -> None:
    frames = [
        floor_frame(people=PEOPLE),
        floor_frame(people=PEOPLE, size=(320, 200)),  # the size changes mid-stream
        floor_frame(people=PEOPLE)[:, :, 0],  # a grey frame
        np.zeros((480, 640, 4), dtype=np.uint8),  # four channels
        np.zeros((0, 0, 3), dtype=np.uint8),  # empty
        np.zeros((480, 640, 7), dtype=np.uint8),  # not an image at all
    ]
    app = learned_app(frames=frames)
    app.set_explain_view(True)
    for detector in ["background", "dark_blobs"]:
        app.switch_detector(detector)
        for step in range(len(frames)):
            sent = app.next_detections(now=float(step))
            assert sent is None or is_valid(sent)
            explain = app.next_explain_frame(now=float(step))
            assert explain is None or is_valid(explain)
        assert is_valid(app.status(now=10.0))


# --- Explain frames (C-4a, PR-4) ---


def run_for(app: VisionApp, seconds: float, start: float = 100.0) -> list[dict]:
    """Run vision at 30 frames per second; return the explain frames it would send."""
    sent = []
    for step in range(round(seconds * 30)):
        now = start + step / 30
        app.next_detections(now)
        explain = app.next_explain_frame(now)
        if explain is not None:
            sent.append(explain)
    return sent


def decode(explain: dict) -> np.ndarray:
    data = np.frombuffer(base64.b64decode(explain["image"]), dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)


def test_no_explain_frames_while_the_view_is_off() -> None:
    assert run_for(learned_app(), seconds=2) == []


def test_explain_frames_follow_the_view_and_the_rate() -> None:
    app = learned_app()
    app.handle({"v": 0, "type": "set_explain_view", "enabled": True}, now=100.0)
    sent = run_for(app, seconds=4)
    assert 19 <= len(sent) <= 21  # default 5 a second
    assert all(is_valid(m) and m["detector"] == "background" for m in sent)
    assert all(m["frame"] == [320, 240] for m in sent)
    assert all(len(m["image"]) < 40_000 for m in sent)
    assert decode(sent[0]).shape == (240, 320, 3)

    app.handle(with_settings(explain_rate=2), now=104.0)
    assert 7 <= len(run_for(app, seconds=4, start=104.0)) <= 9

    app.handle({"v": 0, "type": "set_explain_view", "enabled": False}, now=108.0)
    assert run_for(app, seconds=2, start=108.0) == []


def test_the_preview_is_the_real_picture_and_the_wall_keeps_its_setting() -> None:
    app = learned_app()
    app.handle(with_settings(live_image="hidden"), now=100.0)
    app.handle({"v": 0, "type": "set_preview", "enabled": True}, now=100.0)
    app.next_detections(100.0)
    assert app.next_explain_frame(100.0) is None, "previewing sends nothing to the wall"
    preview = app.next_preview_frame(100.0)
    assert is_valid(preview) and preview["type"] == "preview_frame"
    assert decode(preview)[2, 2].min() > 150, "the light grey floor can be seen"
    assert app.next_preview_frame(100.01) is None, "at the picture rate"

    app.handle({"v": 0, "type": "set_explain_view", "enabled": True}, now=101.0)
    app.next_detections(101.0)
    assert decode(app.next_explain_frame(101.0))[2, 2].max() < 100, "still hidden on the wall"
    assert app.next_preview_frame(101.0) is not None


def test_the_frame_is_forgotten_once_neither_picture_is_wanted() -> None:
    app = learned_app()
    app.set_preview(True)
    app.set_explain_view(True)
    app.next_detections(100.0)
    app.set_explain_view(False)
    assert app._latest_frame is not None
    app.set_preview(False)
    assert app._latest_frame is None


class LeakyDetector(Detector):
    """A badly written detector whose explain() returns the camera frame."""

    name = "leaky"

    def detect(self, frame):
        return []

    def explain(self, frame, detections):
        return frame


@pytest.mark.parametrize("live_image", ["mask", "hidden"])
def test_explain_frames_never_show_the_camera_under_mask_or_hidden(live_image) -> None:
    app = learned_app(frames=[textured_person_frame()])
    app.handle(with_settings(live_image=live_image), now=1.0)
    app.detectors["leaky"] = LeakyDetector(app.settings)
    app.set_explain_view(True)
    for start, detector in enumerate(["background", "dark_blobs", "leaky"]):
        app.switch_detector(detector)
        sent = run_for(app, seconds=0.5, start=100.0 + start)
        assert sent
        assert all(shirt_pixels(decode(explain)) == 0 for explain in sent)


def test_explain_frames_show_the_camera_under_raw() -> None:
    """The other side of the test above: the shirt can be seen when allowed."""
    app = learned_app(frames=[textured_person_frame()])
    app.handle(with_settings(live_image="raw"), now=1.0)
    app.detectors["blind"] = BlindDetector(app.settings)
    app.switch_detector("blind")  # so no mask tint covers the shirt
    app.set_explain_view(True)
    sent = run_for(app, seconds=0.5)
    assert sent and all(shirt_pixels(decode(explain)) > 100 for explain in sent)


class BlindDetector(Detector):
    """A detector that never sees anything."""

    name = "blind"

    def detect(self, frame):
        return []

    def explain(self, frame, detections):
        return np.zeros(frame.shape[:2], dtype=np.uint8)


def test_simulated_people_send_explain_frames_with_markers_only() -> None:
    app = make_app()
    app.set_explain_view(True)
    sent = run_for(app, seconds=1)
    assert 4 <= len(sent) <= 6
    assert all(is_valid(m) and m["detector"] == "simulated" for m in sent)
    assert sent[0]["frame"] == [320, 180]


class BrokenExplainDetector(Detector):
    name = "broken_explain"

    def detect(self, frame):
        return []

    def explain(self, frame, detections):
        raise RuntimeError("cannot explain")


def test_a_failing_explain_does_not_stop_detection() -> None:
    app = learned_app()
    app.detectors["broken_explain"] = BrokenExplainDetector(app.settings)
    app.switch_detector("broken_explain")
    app.set_explain_view(True)
    assert run_for(app, seconds=1) == []
    assert app.next_detections(now=200.0) is not None


def test_explain_frames_reach_the_server() -> None:
    """End to end: the server turns the view on, and explain frames arrive."""
    received: list[dict] = []

    async def scenario() -> None:
        async def handler(connection):
            await connection.send(json.dumps({"v": 0, "type": "set_explain_view", "enabled": True}))
            async for text in connection:
                received.append(json.loads(text))

        async with serve(handler, "127.0.0.1", 0) as server:
            port = server.sockets[0].getsockname()[1]
            task = asyncio.create_task(run(make_app(), f"ws://127.0.0.1:{port}"))
            for _ in range(300):
                if any(m["type"] == "explain_frame" for m in received):
                    break
                await asyncio.sleep(0.01)
            task.cancel()

    asyncio.run(scenario())
    frames = [m for m in received if m["type"] == "explain_frame"]
    assert frames and all(is_valid(m) for m in frames)
