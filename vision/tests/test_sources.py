"""Frame source tests (SPEC.md V-8), using synthetic clips written to a temporary folder."""

from pathlib import Path

import numpy as np

from vision.sources import VideoFileSource
from vision.synthetic import floor_frame

FRAMES = 3


def three_frame_clip(make_clip) -> Path:
    """A clip where a person moves left to right, one frame at a time."""
    return make_clip([floor_frame(people=[(0.2 + 0.3 * i, 0.5)]) for i in range(FRAMES)])


def test_reads_frames_and_reports_their_size(make_clip) -> None:
    source = VideoFileSource(three_frame_clip(make_clip))
    assert source.problem is None
    assert source.frame_size == (640, 480)
    frame = source.read()
    assert isinstance(frame, np.ndarray)
    assert frame.shape == (480, 640, 3)
    source.close()


def test_loops_back_to_the_start(make_clip) -> None:
    source = VideoFileSource(three_frame_clip(make_clip))
    frames = [source.read() for _ in range(FRAMES * 2 + 1)]
    assert all(frame is not None for frame in frames)
    assert source.problem is None
    # Frame 0 and frame 3 are the same picture: the clip started again.
    difference = np.abs(frames[0].astype(int) - frames[FRAMES].astype(int)).mean()
    assert difference < 2
    source.close()


def test_without_looping_it_stops_at_the_end(make_clip) -> None:
    source = VideoFileSource(three_frame_clip(make_clip), loop=False)
    for _ in range(FRAMES):
        assert source.read() is not None
    assert source.read() is None
    assert source.problem == "The clip has ended"
    assert source.read() is None


def test_missing_file_is_a_problem_not_a_crash(tmp_path: Path) -> None:
    source = VideoFileSource(tmp_path / "no-such-clip.mp4")
    assert source.read() is None
    assert source.problem is not None and "not found" in source.problem
    assert source.frame_size is None
    source.close()  # closing twice, or a source that never opened, is fine
    source.close()


def test_unreadable_file_is_a_problem_not_a_crash(tmp_path: Path) -> None:
    junk = tmp_path / "junk.mp4"
    junk.write_bytes(b"this is not a video")
    source = VideoFileSource(junk)
    assert source.read() is None
    assert source.problem is not None
