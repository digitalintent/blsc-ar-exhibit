"""The command line: `python -m vision ...`."""

import pytest
from fake_camera import FakeCamera, FakeCameraRig

from vision.__main__ import build_parser, main, make_source
from vision.camera import CameraSource
from vision.simulated import SimulatedFloor


def test_simulated_is_the_default_source() -> None:
    args = build_parser().parse_args([])
    assert args.source == "simulated"
    assert isinstance(make_source(args), SimulatedFloor)


def test_camera_options_parse() -> None:
    args = build_parser().parse_args(
        ["--source", "camera", "--camera", "1", "--width", "640", "--height", "480"]
    )
    assert (args.source, args.camera, args.width, args.height) == ("camera", 1, 640, 480)


def test_camera_defaults() -> None:
    args = build_parser().parse_args(["--source", "camera"])
    assert (args.camera, args.width, args.height) == (0, 1280, 720)


def test_camera_source_is_made_with_the_options() -> None:
    args = build_parser().parse_args(["--source", "camera", "--camera", "2", "--width", "800"])
    rig = FakeCameraRig({2: FakeCamera()})
    source = make_source(args, open_capture=rig.open)
    try:
        assert isinstance(source, CameraSource)
        assert source.index == 2
        assert source.requested_size == (800, 720)
        assert source.problem is None
    finally:
        source.close()


def test_list_cameras_prints_what_opens_and_exits(capsys: pytest.CaptureFixture) -> None:
    rig = FakeCameraRig({0: FakeCamera(size=(1280, 720)), 3: FakeCamera(size=(640, 480))})
    main(["--list-cameras"], open_capture=rig.open)
    output = capsys.readouterr().out
    assert "Camera 0: works, 1280x720" in output
    assert "Camera 1: nothing found" in output
    assert "Camera 3: works, 640x480" in output
    assert "Camera 5: nothing found" in output
    assert "Camera 6" not in output


def test_bad_sizes_are_refused() -> None:
    with pytest.raises(SystemExit):
        main(["--source", "camera", "--width", "0"])


def test_file_source_needs_a_file() -> None:
    with pytest.raises(SystemExit):
        main(["--source", "file"])
