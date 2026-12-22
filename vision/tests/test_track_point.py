"""Which part of a person is reported (the `track_point` setting, SPEC.md V-4).

These tests put a pretend camera on a ladder beside a 2.2 x 1.8 m floor, draw
a standing person as it would see them, and work out where on the floor the
detection lands, the way the game does.
"""

import cv2
import numpy as np
import pytest

from vision.contract import default_settings, is_valid
from vision.detectors.background import LEARN_FRAMES, BackgroundDetector
from vision.detectors.base import blob_positions
from vision.detectors.dark_blobs import DarkBlobsDetector
from vision.synthetic import floor_frame

SIZE = (1280, 720)
FLOOR = [(0.0, 0.0), (2.2, 0.0), (2.2, 1.8), (0.0, 1.8)]  # metres
MOUNTS = {"short side": (-0.8, 0.9, 2.6), "room corner": (-0.6, -0.6, 2.6)}
SPOTS = [(0.6, 0.9), (1.1, 0.9), (1.8, 0.5), (1.8, 1.4)]


class LadderCamera:
    """A camera at `position` (metres), the right way up, aimed at the middle of the floor."""

    def __init__(self, position: tuple[float, float, float]) -> None:
        self.position = np.array(position)
        ahead = np.array([1.1, 0.9, 0.0]) - self.position
        ahead /= np.linalg.norm(ahead)
        # The camera is level, so "right" in the picture is a quarter turn from
        # where it points on the floor. (Floor y runs down the plan, like a picture.)
        right = np.array([-ahead[1], ahead[0], 0.0])
        right /= np.linalg.norm(right)
        # "Down" is square to both of the others, and points at the floor (z is height).
        down = np.cross(right, ahead)
        down *= -np.sign(down[2])
        self.axes = np.array([right, down, ahead])

    def pixel(self, x: float, y: float, z: float) -> tuple[float, float]:
        across, down, away = self.axes @ (np.array([x, y, z]) - self.position)
        focal = SIZE[0] / 2  # a 90 degree wide view
        return SIZE[0] / 2 + focal * across / away, SIZE[1] / 2 + focal * down / away

    def picture_of(self, spot: tuple[float, float], height: float = 1.4) -> np.ndarray:
        """The floor with someone standing on `spot`: a cylinder 36 cm wide."""
        angles = np.linspace(0, 2 * np.pi, 24)
        outline = [
            self.pixel(spot[0] + 0.18 * np.cos(a), spot[1] + 0.18 * np.sin(a), z)
            for a in angles
            for z in (0.0, height)
        ]
        frame = floor_frame(size=SIZE)
        hull = cv2.convexHull(np.array(outline, dtype=np.float32)).astype(np.int32)
        cv2.fillConvexPoly(frame, hull, (60, 50, 40))
        return frame

    def on_the_floor(self, detection: dict) -> np.ndarray:
        """Where on the floor (metres) the game would put this detection."""
        corners = np.array([self.pixel(x, y, 0) for x, y in FLOOR], dtype=np.float32)
        to_floor = cv2.getPerspectiveTransform(corners, np.array(FLOOR, dtype=np.float32))
        point = np.array([[[detection["x"] * SIZE[0], detection["y"] * SIZE[1]]]], np.float32)
        return cv2.perspectiveTransform(point, to_floor)[0, 0]


def settings(track_point: str) -> dict:
    return {**default_settings(), "track_point": track_point}


def error_in_metres(mount: str, spot: tuple[float, float], track_point: str) -> float:
    camera = LadderCamera(MOUNTS[mount])
    [detection] = DarkBlobsDetector(settings(track_point)).detect(camera.picture_of(spot))
    return float(np.linalg.norm(camera.on_the_floor(detection) - spot))


@pytest.mark.parametrize("mount", MOUNTS)
@pytest.mark.parametrize("spot", SPOTS)
def test_feet_puts_people_where_they_stand_from_an_angle(mount: str, spot) -> None:
    feet = error_in_metres(mount, spot, "feet")
    assert feet < 0.2
    assert feet < error_in_metres(mount, spot, "middle") / 2


def test_the_middle_is_the_default() -> None:
    assert default_settings()["track_point"] == "middle"


def test_feet_with_the_background_detector() -> None:
    camera = LadderCamera(MOUNTS["short side"])
    detector = BackgroundDetector(settings("feet"))
    for seed in range(LEARN_FRAMES):
        detector.detect(floor_frame(size=SIZE, noise=2, seed=seed))
    [detection] = detector.detect(camera.picture_of((1.1, 0.9)))
    assert np.linalg.norm(camera.on_the_floor(detection) - (1.1, 0.9)) < 0.2

    # Staff can change it at any time, without learning the floor again.
    detector.apply_settings(settings("middle"))
    [middle] = detector.detect(camera.picture_of((1.1, 0.9)))
    assert middle["y"] < detection["y"]


def test_each_blob_gets_its_own_feet() -> None:
    mask = np.zeros((100, 200), np.uint8)
    # An L leaning over a second blob: its box overlaps the other one.
    mask[10:80, 10:20] = 255
    mask[10:20, 10:90] = 255
    mask[40:90, 60:80] = 255
    found = sorted(blob_positions(mask, 0.001, "feet"), key=lambda d: d["x"])
    assert [round(d["x"] * 200) for d in found] == [14, 70]
    assert all(d["y"] > 0.7 for d in found)
    detections = {"v": 0, "type": "detections", "t": 0, "detector": "x", "frame": [200, 100]}
    assert is_valid({**detections, "detections": found})


def test_a_one_row_blob_does_not_crash() -> None:
    mask = np.zeros((50, 50), np.uint8)
    mask[49, 10:30] = 255
    [detection] = blob_positions(mask, 0, "feet")
    assert detection["y"] == pytest.approx(49 / 50)
