"""A camera driver that stops answering must end the process (SPEC.md R-2)."""

import subprocess
import sys
import textwrap
import threading

from fake_camera import FakeCamera

from vision.camera import HUNG_SECONDS, CameraSource

# Run in a fresh Python, because vision ends the whole process.
HANGING_VISION = textwrap.dedent(
    """
    import threading
    from fake_camera import FakeCamera

    import vision.app
    import vision.camera
    from vision.__main__ import main

    class Hangs(FakeCamera):
        def read(self):
            threading.Event().wait()  # never returns

    vision.camera.HUNG_SECONDS = 0.5
    vision.app.HUNG_CHECK_SECONDS = 0.1
    vision.app.SETTINGS_WAIT_SECONDS = 0
    # No server is listening: the check must not depend on one.
    main(["--source", "camera", "--server", "ws://127.0.0.1:1/ws"], open_capture=lambda i: Hangs())
    """
)


def test_vision_exits_when_a_camera_read_never_returns():
    result = subprocess.run(
        [sys.executable, "-c", HANGING_VISION],
        cwd=__file__.rsplit("test_hung_camera.py", 1)[0],
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 1
    assert "has stopped answering" in result.stderr


def test_hung_only_after_one_read_has_taken_too_long():
    now = [0.0]
    reading, release = threading.Event(), threading.Event()

    class Slow(FakeCamera):
        def read(self):
            reading.set()
            release.wait()
            return super().read()

    source = CameraSource(open_capture=lambda i: Slow(), lock=False, clock=lambda: now[0])
    try:
        assert reading.wait(5)
        now[0] = HUNG_SECONDS - 1
        assert not source.hung
        now[0] = HUNG_SECONDS + 1
        assert source.hung
    finally:
        release.set()
        source.close()


def test_a_camera_that_never_opens_is_noticed_without_holding_vision_up(monkeypatch):
    monkeypatch.setattr("vision.camera.sys.platform", "win32")  # macOS opens it itself
    now = [0.0]
    opening, release = threading.Event(), threading.Event()

    def stuck(index):
        opening.set()
        release.wait()
        return FakeCamera()

    source = CameraSource(
        open_capture=stuck, lock=False, clock=lambda: now[0], list_cameras=lambda: []
    )
    try:
        assert opening.wait(5)
        assert source.starting
        now[0] = HUNG_SECONDS + 1
        assert source.hung
    finally:
        release.set()
        source.close()


def test_a_missing_camera_is_not_hung():
    now = [0.0]

    class Closed(FakeCamera):
        def isOpened(self):
            return False

    source = CameraSource(open_capture=lambda i: Closed(), background=False, clock=lambda: now[0])
    source.step()
    now[0] = 10 * HUNG_SECONDS
    assert not source.hung  # it keeps trying to open it, which is not a hang
