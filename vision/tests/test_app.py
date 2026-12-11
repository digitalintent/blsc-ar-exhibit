import asyncio
import json
import random

from websockets.asyncio.server import serve

from vision.app import VisionApp, run
from vision.contract import default_settings, is_valid
from vision.simulated import SimulatedFloor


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
