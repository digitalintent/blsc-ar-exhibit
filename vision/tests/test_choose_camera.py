"""Choosing a camera by name (SPEC.md V-1, P-13)."""

import cv2_enumerate_cameras
from cv2_enumerate_cameras import CameraInfo
from fake_camera import FakeCamera, FakeCameraRig, FakeClock

from vision.__main__ import main
from vision.app import VisionApp
from vision.camera import (
    MAX_NAME_LENGTH,
    RETRY_SECONDS,
    CameraSource,
    connected_cameras,
    find_camera,
)
from vision.contract import default_settings, is_valid

WEBCAM = {"index": 0, "name": "Webcam"}
CEILING = {"index": 1, "name": "Ceiling"}


class Computer:
    """A computer with cameras, some opened by number and listed by name."""

    def __init__(self) -> None:
        self.webcam = FakeCamera(size=(320, 240))
        self.ceiling = FakeCamera(size=(640, 480))
        self.rig = FakeCameraRig({0: self.webcam, 1: self.ceiling})
        self.listed = [WEBCAM, CEILING]
        self.clock = FakeClock()

    def source(self, **options) -> CameraSource:
        return CameraSource(
            0,
            open_capture=self.rig.open,
            background=False,
            clock=self.clock,
            list_cameras=lambda: self.listed,
            **options,
        )

    def picture_size(self, source: CameraSource) -> tuple[int, int]:
        """Let the camera warm up, and say how big its pictures are."""
        source.step()
        self.clock.now += 10
        source.step()
        source.step()
        frame = source.read()
        return frame.shape[1], frame.shape[0]


def test_the_chosen_camera_replaces_the_one_in_use() -> None:
    computer = Computer()
    source = computer.source()
    assert computer.picture_size(source) == (320, 240)
    session = source.session

    source.choose(CEILING)
    assert computer.picture_size(source) == (640, 480)
    assert computer.webcam.released, "the old camera is let go"
    assert source.session > session, "so the empty floor is learned again"
    assert source.description.startswith("Ceiling (camera 1), 640x480")

    opens = computer.rig.opens
    source.choose(dict(CEILING))  # every settings change repeats the choice
    source.step()
    assert computer.rig.opens == opens

    source.choose(None)
    assert computer.picture_size(source) == (320, 240)


def test_choosing_the_camera_already_in_use_does_not_interrupt_it() -> None:
    computer = Computer()
    source = computer.source()
    computer.picture_size(source)
    for choice in (WEBCAM, {"index": 7, "name": "Webcam"}, None):
        source.choose(choice)
        source.step()
        assert computer.rig.opens == 1 and not computer.webcam.released


def test_the_camera_in_use_is_known_by_name_not_number() -> None:
    computer = Computer()
    source = computer.source()
    computer.picture_size(source)
    # Plugging in the ceiling camera took over the webcam's number.
    computer.rig.cameras = {0: computer.ceiling, 1: computer.webcam}
    computer.listed = [{"index": 0, "name": "Ceiling"}, {"index": 1, "name": "Webcam"}]
    source.choose({"index": 0, "name": "Ceiling"})
    assert computer.picture_size(source) == (640, 480)


def test_two_cameras_with_one_name_are_told_apart_by_number() -> None:
    computer = Computer()
    computer.listed = [{"index": 0, "name": "Twin"}, {"index": 1, "name": "Twin"}]
    source = computer.source()
    computer.picture_size(source)
    source.choose({"index": 1, "name": "Twin"})
    assert computer.picture_size(source) == (640, 480)


def test_the_choice_follows_the_name_when_numbers_change() -> None:
    computer = Computer()
    computer.rig.cameras = {0: computer.ceiling, 1: computer.webcam}
    computer.listed = [{"index": 0, "name": "Ceiling"}, {"index": 1, "name": "Webcam"}]
    source = computer.source()
    source.choose(CEILING)
    assert computer.picture_size(source) == (640, 480)


def test_a_missing_chosen_camera_is_reported_not_replaced() -> None:
    computer = Computer()
    computer.listed = [WEBCAM]
    source = computer.source(open_now=False)
    source.choose(CEILING)
    source.start()
    assert computer.rig.opens == 0, "the webcam must not be used instead"
    assert "Ceiling, isn't plugged in" in source.problem

    computer.listed = [WEBCAM, CEILING]
    computer.clock.now += RETRY_SECONDS
    assert computer.picture_size(source) == (640, 480)
    assert source.problem is None


def test_finding_a_camera() -> None:
    twin = {"index": 2, "name": "Ceiling"}
    assert find_camera(twin, [CEILING, twin]) == 2, "the number tells twins apart"
    assert find_camera({"index": 5, "name": "Ceiling"}, [WEBCAM, CEILING]) == 1
    assert find_camera(CEILING, [WEBCAM]) is None
    assert find_camera(CEILING, []) == 1, "with no list, go by the number"


def test_vision_waits_for_the_settings_so_it_opens_the_right_camera_first() -> None:
    computer = Computer()
    source = computer.source(open_now=False)
    app = VisionApp(source, rate=30)
    assert computer.rig.opens == 0

    settings = {**default_settings(), "camera": CEILING}
    app.handle({"v": 0, "type": "settings", "settings": settings}, now=1.0)
    assert computer.picture_size(source) == (640, 480)
    assert computer.webcam.reads == 0


def test_status_lists_the_cameras() -> None:
    app = VisionApp(Computer().source(), rate=30)
    assert "cameras" not in app.status(now=1.0)
    app.cameras = [WEBCAM, CEILING]
    status = app.status(now=1.0)
    assert is_valid(status)
    assert status["cameras"] == [WEBCAM, CEILING]


def list_from_system(monkeypatch, *cameras: tuple[int, str | None]) -> None:
    found = [CameraInfo(index, name, None, None, None, 0) for index, name in cameras]
    monkeypatch.setattr(cv2_enumerate_cameras, "enumerate_cameras", lambda backend: found)


def test_names_are_made_fit_for_the_contract(monkeypatch) -> None:
    list_from_system(monkeypatch, (1, "x" * 500), (0, None))
    assert connected_cameras() == [
        {"index": 0, "name": "Camera 0"},
        {"index": 1, "name": "x" * MAX_NAME_LENGTH},
    ]


def test_a_system_that_wont_list_cameras_is_survived(monkeypatch) -> None:
    def broken(backend):
        raise OSError("driver trouble")

    monkeypatch.setattr(cv2_enumerate_cameras, "enumerate_cameras", broken)
    assert connected_cameras() == []


def test_the_installer_gets_its_list_as_a_file(monkeypatch, tmp_path) -> None:
    list_from_system(monkeypatch, (0, "Webcam"), (1, "Caméra"))
    path = tmp_path / "cameras.txt"
    main(["--save-camera-list", str(path)])
    text = path.read_bytes().decode("utf-8")
    assert text.startswith("\ufeff"), "the installer needs the UTF-8 mark"
    assert text.lstrip("\ufeff").splitlines() == ["0\tWebcam", "1\tCaméra"]
