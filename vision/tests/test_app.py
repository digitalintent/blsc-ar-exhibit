import asyncio
import json
import random

from websockets.asyncio.server import serve

from vision.app import VisionApp, run
from vision.contract import default_settings, is_valid
from vision.detectors import DEFAULT_DETECTOR, Detector, detector_names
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
    clip = make_clip([floor_frame(people=PEOPLE) for _ in range(3)])
    return VisionApp(VideoFileSource(clip), rate=30)


def test_simulated_status_is_unchanged() -> None:
    status = make_app().status(now=1.0)
    assert status["ok"] is True
    assert status["detector"] == "simulated"
    assert status["detectors"] == ["simulated"]
    assert status["camera_connected"] is False


def test_file_source_runs_the_detector_end_to_end(make_clip) -> None:
    app = make_file_app(make_clip)
    for _ in range(10):  # more frames than the clip has, so it loops
        sent = app.next_detections(now=5.0)
        assert sent is not None and is_valid(sent)
        assert sent["detector"] == DEFAULT_DETECTOR
        assert sent["frame"] == [640, 480]
        found = sorted((d["x"], d["y"]) for d in sent["detections"])
        assert len(found) == len(PEOPLE)
        for (x, y), (ex, ey) in zip(found, sorted(PEOPLE), strict=True):
            assert abs(x - ex) < 0.01 and abs(y - ey) < 0.01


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
    assert app.next_detections(now=1.0) is not None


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
    assert app.next_detections(now=2.0) is not None
    assert app.status(now=2.0)["ok"] is True


def test_detectors_receive_new_settings(make_clip) -> None:
    app = make_file_app(make_clip)
    changed = {**default_settings(), "explain_rate": 2}
    app.handle({"v": 0, "type": "settings", "settings": changed}, now=1.0)
    assert all(d.settings["explain_rate"] == 2 for d in app.detectors.values())


def test_request_corners_with_a_file_source_gets_a_valid_answer(make_clip) -> None:
    reply = make_file_app(make_clip).handle({"v": 0, "type": "request_corners"}, now=1.0)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is None
