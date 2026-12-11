"""Camera source tests (SPEC.md V-1, V-2), with a fake camera instead of hardware."""

import threading
import time

import cv2
import pytest
from fake_camera import AUTO_CONTROLS, FakeCamera, FakeCameraRig, FakeClock

from vision import camera as camera_module
from vision.camera import (
    FAILED_READS_BEFORE_LOST,
    RETRY_SECONDS,
    STALLED_SECONDS,
    CameraSource,
    list_cameras,
)

WARMUP = 2.0


def make_source(
    rig: FakeCameraRig, clock: FakeClock, lock: bool = True, size: tuple[int, int] = (640, 480)
) -> CameraSource:
    """A camera source driven by the test: no thread, a pretend clock."""
    return CameraSource(
        0,
        size,
        open_capture=rig.open,
        warmup_seconds=WARMUP,
        lock=lock,
        background=False,
        clock=clock,
    )


def warm_up(source: CameraSource, clock: FakeClock) -> None:
    """Let the warm-up pass and the camera settle."""
    clock.now += WARMUP + 0.1
    source.step()  # this read finishes the warm-up and locks the controls


def picture_number(frame) -> int:
    return int(frame[0, 0, 0]) + 256 * int(frame[0, 0, 1])


def test_delivers_pictures_after_warming_up() -> None:
    clock = FakeClock()
    source = make_source(FakeCameraRig(), clock)
    assert source.problem is None
    source.step()
    assert source.read() is None, "warm-up pictures are thrown away"
    assert "warming up" in source.description

    warm_up(source, clock)
    assert "warming up" not in source.description
    source.step()
    frame = source.read()
    assert frame is not None and frame.shape == (480, 640, 3)
    assert source.read() is None, "the same picture is only handed over once"
    source.step()
    assert source.read() is not None
    assert source.problem is None
    source.close()


def test_reports_the_size_the_camera_really_gives() -> None:
    rig = FakeCameraRig({0: FakeCamera(size=(640, 360))})
    clock = FakeClock()
    source = make_source(rig, clock, size=(1280, 720))
    source.step()
    assert source.frame_size == (640, 360)
    assert "640x360" in source.description
    # It asked for what we wanted.
    asked = dict(rig.cameras[0].history)
    assert asked[cv2.CAP_PROP_FRAME_WIDTH] == 1280
    assert asked[cv2.CAP_PROP_FRAME_HEIGHT] == 720
    source.close()


def test_missing_camera_is_a_problem_and_retried_without_spinning() -> None:
    rig = FakeCameraRig({})
    clock = FakeClock()
    source = make_source(rig, clock)
    assert source.problem is not None and "Could not open camera 0" in source.problem
    assert source.read() is None
    assert rig.opens == 1

    # Not due yet: it waits rather than trying again straight away.
    assert source.step() > 0
    assert rig.opens == 1

    clock.now += RETRY_SECONDS
    source.step()
    assert rig.opens == 2

    # Plug a camera in: the next attempt finds it.
    rig.cameras[0] = FakeCamera()
    clock.now += RETRY_SECONDS
    source.step()
    assert source.problem is None
    assert source.session == 1
    source.close()


def test_an_error_while_opening_is_a_problem_not_a_crash() -> None:
    def broken(index: int):
        raise RuntimeError("driver exploded")

    source = CameraSource(0, open_capture=broken, background=False, clock=FakeClock())
    assert source.problem is not None and "Could not open camera 0" in source.problem
    source.close()


def test_unplugged_camera_is_reported_and_recovers_when_plugged_back_in() -> None:
    rig = FakeCameraRig()
    clock = FakeClock()
    source = make_source(rig, clock)
    warm_up(source, clock)
    source.step()
    assert source.read() is not None
    assert source.session == 1

    rig.cameras[0].plugged_in = False
    waits = [source.step() for _ in range(FAILED_READS_BEFORE_LOST)]
    assert all(wait > 0 for wait in waits), "a failing camera must not spin the CPU"
    assert source.problem is not None and "stopped sending pictures" in source.problem
    assert source.read() is None
    assert rig.cameras[0].released

    # Plugged back in: after the retry delay it opens again and warms up afresh.
    rig.cameras[0].plugged_in = True
    clock.now += RETRY_SECONDS
    source.step()
    assert source.problem is None
    assert source.session == 2
    source.step()
    assert source.read() is None, "warming up again"
    warm_up(source, clock)
    source.step()
    assert source.read() is not None
    source.close()


def test_one_failed_read_is_not_a_lost_camera() -> None:
    rig = FakeCameraRig()
    clock = FakeClock()
    source = make_source(rig, clock)
    warm_up(source, clock)
    rig.cameras[0].plugged_in = False
    source.step()
    rig.cameras[0].plugged_in = True
    source.step()
    assert source.problem is None
    assert source.read() is not None
    source.close()


def test_a_camera_that_stops_sending_is_reported() -> None:
    clock = FakeClock()
    source = make_source(FakeCameraRig(), clock)
    warm_up(source, clock)
    # The reading thread is stuck waiting for a picture that never comes.
    clock.now += STALLED_SECONDS + 1
    assert source.problem is not None and "has not sent a picture" in source.problem
    source.close()


def test_controls_lock_when_the_camera_accepts_them() -> None:
    camera = FakeCamera(accepts=AUTO_CONTROLS)
    clock = FakeClock()
    source = make_source(FakeCameraRig({0: camera}), clock)
    assert source.controls_locked is False, "not locked until warm-up is over"
    warm_up(source, clock)
    assert source.controls_locked is True
    assert camera.settings[cv2.CAP_PROP_AUTO_WB] == 0
    assert camera.settings[cv2.CAP_PROP_AUTOFOCUS] == 0
    assert "automatic" not in source.description

    # Closing hands the controls back to the camera, for the next app.
    source.close()
    assert camera.settings[cv2.CAP_PROP_AUTO_WB] == 1
    assert camera.settings[cv2.CAP_PROP_AUTOFOCUS] == 1
    assert camera.released


def test_controls_the_camera_refuses_are_reported() -> None:
    camera = FakeCamera(accepts=(cv2.CAP_PROP_AUTO_EXPOSURE,))
    clock = FakeClock()
    source = make_source(FakeCameraRig({0: camera}), clock)
    warm_up(source, clock)
    assert source.controls_locked is False
    assert "white balance and focus left on automatic" in source.description
    source.close()


def test_a_control_that_changes_the_picture_is_put_back_to_automatic() -> None:
    # Like the test laptop's webcam: manual exposure jumps to a dark stored value.
    camera = FakeCamera(accepts=AUTO_CONTROLS, changes_picture=(cv2.CAP_PROP_AUTO_EXPOSURE,))
    clock = FakeClock()
    source = make_source(FakeCameraRig({0: camera}), clock)
    warm_up(source, clock)
    assert source.controls_locked is False
    assert "exposure left on automatic" in source.description
    assert not camera.dark, "exposure is back on automatic"
    assert camera.settings[cv2.CAP_PROP_AUTO_EXPOSURE] == 0.75
    assert camera.settings[cv2.CAP_PROP_AUTO_WB] == 0, "white balance stays locked"
    source.close()


def test_locking_can_be_turned_off() -> None:
    camera = FakeCamera(accepts=AUTO_CONTROLS)
    clock = FakeClock()
    source = make_source(FakeCameraRig({0: camera}), clock, lock=False)
    warm_up(source, clock)
    assert source.controls_locked is False
    assert camera.settings == {}
    source.close()


def test_reading_thread_keeps_only_the_latest_picture() -> None:
    camera = FakeCamera()
    camera.read_delay = threading.Event()  # about 2 ms per picture
    source = CameraSource(
        0, open_capture=FakeCameraRig({0: camera}).open, warmup_seconds=0, lock=False
    )
    try:
        deadline = time.monotonic() + 5
        first = None
        while first is None and time.monotonic() < deadline:
            first = source.read()
            time.sleep(0.01)
        assert first is not None, "pictures arrive from the thread"

        time.sleep(0.1)  # the camera sends many pictures meanwhile
        started = time.monotonic()
        latest = source.read()
        assert time.monotonic() - started < 0.05, "read() never waits for the camera"
        assert latest is not None
        # The one handed over is the newest, not the next in a queue.
        assert picture_number(latest) - picture_number(first) > 5
        assert camera.reads - picture_number(latest) < 5
    finally:
        source.close()
    assert camera.released, "close() stops the thread and lets go of the camera"


def test_reading_thread_survives_a_driver_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(camera_module, "RETRY_SECONDS", 0.01)
    camera = FakeCamera()
    real_read = camera.read
    calls = {"n": 0}

    def flaky_read():
        calls["n"] += 1
        if calls["n"] == 3:
            raise RuntimeError("driver hiccup")
        return real_read()

    camera.read = flaky_read
    source = CameraSource(
        0, open_capture=FakeCameraRig({0: camera}).open, warmup_seconds=0, lock=False
    )
    try:
        deadline = time.monotonic() + 5
        while (source.session < 2 or source.read() is None) and time.monotonic() < deadline:
            time.sleep(0.01)
        assert source.session >= 2, "it reopened the camera after the error"
        assert source.problem is None
    finally:
        source.close()


def test_list_cameras_says_what_opens() -> None:
    rig = FakeCameraRig({0: FakeCamera(size=(1280, 720)), 2: FakeCamera(size=(640, 480))})
    lines = list_cameras(range(4), open_capture=rig.open)
    assert lines == [
        "Camera 0: works, 1280x720 (FAKE)",
        "Camera 1: nothing found",
        "Camera 2: works, 640x480 (FAKE)",
        "Camera 3: nothing found",
    ]
    assert all(camera.released for camera in rig.cameras.values())


def test_list_cameras_survives_a_broken_camera() -> None:
    def broken(index: int):
        raise RuntimeError("no driver")

    assert list_cameras(range(1), open_capture=broken) == [
        "Camera 0: error while opening (no driver)"
    ]
