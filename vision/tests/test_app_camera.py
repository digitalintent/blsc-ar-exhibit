"""Vision with a (fake) camera: status, replugging and finding corners (SPEC.md V-1, V-2, V-7)."""

from fake_camera import AUTO_CONTROLS, FakeCamera, FakeCameraRig, FakeClock

from vision.app import CORNERS_WAIT_SECONDS, VisionApp
from vision.camera import FAILED_READS_BEFORE_LOST, RETRY_SECONDS, CameraSource
from vision.contract import default_settings, is_valid
from vision.detectors.background import LEARN_FRAMES
from vision.sources import VideoFileSource
from vision.synthetic import floor_frame

SQUARE = [(0.15, 0.15), (0.85, 0.15), (0.85, 0.85), (0.15, 0.85)]
REQUEST_CORNERS = {"v": 0, "type": "request_corners"}


def camera_app(camera: FakeCamera) -> tuple[VisionApp, CameraSource, FakeClock]:
    """Vision on a fake camera that has finished warming up."""
    clock = FakeClock()
    source = CameraSource(
        0, open_capture=FakeCameraRig({0: camera}).open, background=False, clock=clock
    )
    clock.now += 10
    source.step()  # warm-up over
    return VisionApp(source, rate=30), source, clock


def next_frame(app: VisionApp, source: CameraSource) -> dict | None:
    source.step()
    return app.next_detections(now=1.0)


def test_status_reports_a_working_camera_and_its_controls() -> None:
    app, source, _ = camera_app(FakeCamera(accepts=AUTO_CONTROLS))
    status = app.status(now=1.0)
    assert is_valid(status)
    assert status["ok"] is True
    assert status["camera_connected"] is True
    assert status["camera_controls_locked"] is True
    assert status["message"].startswith("Camera 0, 640x480, detector background")
    source.close()


def test_status_says_when_controls_are_not_locked() -> None:
    app, source, _ = camera_app(FakeCamera())
    status = app.status(now=1.0)
    assert status["ok"] is True, "unlocked controls are a note, not a failure"
    assert status["camera_controls_locked"] is False
    assert "exposure, white balance and focus left on automatic" in status["message"]
    source.close()


def test_file_and_simulated_sources_do_not_report_camera_controls(make_clip) -> None:
    clip = make_clip([floor_frame()])
    app = VisionApp(VideoFileSource(clip), rate=30)
    assert "camera_controls_locked" not in app.status(now=1.0)


def test_unplugged_camera_is_reported_and_the_floor_relearned_when_it_returns() -> None:
    camera = FakeCamera()
    app, source, clock = camera_app(camera)
    for _ in range(LEARN_FRAMES):
        assert app.status(now=1.0)["camera_starting"] is True
        assert next_frame(app, source) is None, "learning, so it can't say who is there"
    assert next_frame(app, source) is not None
    assert "learning" not in app.status(now=1.0)["message"]
    assert app.status(now=1.0)["camera_starting"] is False

    camera.plugged_in = False
    for _ in range(FAILED_READS_BEFORE_LOST):
        assert next_frame(app, source) is None
    status = app.status(now=2.0)
    assert is_valid(status)
    assert status["ok"] is False
    assert status["camera_connected"] is False
    assert "stopped sending pictures" in status["message"]
    assert status["camera_starting"] is False, "it's missing, which needs someone to act"

    camera.plugged_in = True
    clock.now += RETRY_SECONDS
    source.step()  # opens it again
    clock.now += 10
    source.step()  # warm-up over
    assert next_frame(app, source) is None
    status = app.status(now=3.0)
    assert status["ok"] is True and status["camera_connected"] is True
    assert "learning the empty floor" in status["message"], "a fresh start re-learns"
    source.close()


def test_corners_are_found_in_the_camera_picture() -> None:
    picture = floor_frame(play_area=SQUARE, size=(1280, 720))
    app, source, _ = camera_app(FakeCamera(picture=picture))
    assert app.handle(REQUEST_CORNERS, now=1.0) is None, "answered with the next frame"
    assert app.next_corners_result(now=1.0) is None, "no frame yet"
    next_frame(app, source)
    reply = app.next_corners_result(now=1.0)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is not None
    for (x, y), (ex, ey) in zip(reply["corners"], SQUARE, strict=True):
        assert abs(x - ex) < 0.015 and abs(y - ey) < 0.015
    source.close()


def test_the_answer_says_which_tape_was_seen_when_a_corner_is_missing() -> None:
    picture = floor_frame(tape_corners=SQUARE[:3], size=(1280, 720))
    app, source, _ = camera_app(FakeCamera(picture=picture))
    app.handle(REQUEST_CORNERS, now=1.0)
    next_frame(app, source)
    reply = app.next_corners_result(now=1.0)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is None
    assert [mark["kind"] for mark in reply["marks"]] == ["corner"] * 3
    source.close()


def test_a_best_guess_is_sent_with_its_warning() -> None:
    picture = floor_frame(tape_corners=SQUARE[:3], size=(1280, 720))
    x, y = round(SQUARE[3][0] * 1280), round(SQUARE[3][1] * 720)
    picture[y - 9 : y, x : x + 9] = (255, 80, 0)  # a scrap of tape on the last corner
    app, source, _ = camera_app(FakeCamera(picture=picture))
    app.handle(REQUEST_CORNERS, now=1.0)
    next_frame(app, source)
    reply = app.next_corners_result(now=1.0)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is not None
    assert "Best guess" in reply["message"]
    assert len(reply["marks"]) == 4
    source.close()


def test_corners_use_the_tape_colour_setting() -> None:
    picture = floor_frame(play_area=SQUARE, tape_colour=(0, 0, 220))  # red tape
    app, source, _ = camera_app(FakeCamera(picture=picture))
    app.handle(REQUEST_CORNERS, now=1.0)
    next_frame(app, source)
    reply = app.next_corners_result(now=1.0)
    assert reply["corners"] is None
    assert reply["message"] == "No tape of colour #0050ff in view."

    app.handle(
        {"v": 0, "type": "settings", "settings": {**default_settings(), "tape_color": "#dc0000"}},
        now=1.0,
    )
    app.handle(REQUEST_CORNERS, now=2.0)
    next_frame(app, source)
    assert app.next_corners_result(now=2.0)["corners"] is not None
    source.close()


def test_corners_with_no_camera_are_answered_straight_away() -> None:
    clock = FakeClock()
    source = CameraSource(0, open_capture=FakeCameraRig({}).open, background=False, clock=clock)
    app = VisionApp(source, rate=30)
    reply = app.handle(REQUEST_CORNERS, now=1.0)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is None
    assert "Could not open camera 0" in reply["message"]
    source.close()


def test_corners_give_up_if_no_picture_arrives() -> None:
    app, source, _ = camera_app(FakeCamera())
    app.handle(REQUEST_CORNERS, now=1.0)
    assert app.next_corners_result(now=1.0 + CORNERS_WAIT_SECONDS / 2) is None
    reply = app.next_corners_result(now=1.0 + CORNERS_WAIT_SECONDS)
    assert reply is not None and is_valid(reply)
    assert reply["corners"] is None
    assert "No camera picture arrived" in reply["message"]
    source.close()


def test_a_corner_finding_error_is_an_answer_not_a_crash(monkeypatch) -> None:
    def broken(frame, tape_color):
        raise ValueError("oops")

    monkeypatch.setattr("vision.app.find_corners", broken)
    app, source, _ = camera_app(FakeCamera())
    app.handle(REQUEST_CORNERS, now=1.0)
    next_frame(app, source)
    reply = app.next_corners_result(now=1.0)
    assert reply["corners"] is None and "oops" in reply["message"]
    # Detection carries on.
    for _ in range(LEARN_FRAMES):
        next_frame(app, source)
    assert next_frame(app, source) is not None
    source.close()


def test_corners_frame_is_not_kept_after_answering() -> None:
    app, source, _ = camera_app(FakeCamera())
    app.handle(REQUEST_CORNERS, now=1.0)
    next_frame(app, source)
    app.next_corners_result(now=1.0)
    assert app._corners_frame is None
    next_frame(app, source)
    assert app._corners_frame is None, "frames are only kept while a request waits"
    source.close()


def test_camera_size_is_reported_in_detections() -> None:
    app, source, _ = camera_app(FakeCamera(size=(320, 240)))
    for _ in range(LEARN_FRAMES):
        next_frame(app, source)
    detections = next_frame(app, source)
    assert detections["frame"] == [320, 240]
    source.close()
