"""Explain image tests: the live image setting is always respected (SPEC.md C-4a, PR-4)."""

import base64

import cv2
import numpy as np
import pytest

from vision.explain import (
    BACKGROUND_COLOUR,
    EXPLAIN_WIDTH,
    MARKER_COLOUR,
    MASK_COLOUR,
    encode_jpeg,
    explain_image,
)
from vision.synthetic import floor_frame

PERSON = (0.5, 0.5)
DETECTIONS = [{"kind": "person", "x": 0.5, "y": 0.5, "confidence": None}]

# Colours in BGR order, for a person wearing a loud checked shirt.
MAGENTA = (255, 0, 255)
YELLOW = (0, 255, 255)


def textured_person_frame() -> np.ndarray:
    """A floor with one person in a magenta and yellow checked shirt.

    Nothing the explain image draws itself is magenta or yellow, so any such
    pixel in the output must have come from the camera picture.
    """
    frame = floor_frame()
    squares = (np.indices((480, 640)) // 8).sum(axis=0) % 2 == 0
    shirt = np.where(squares[..., np.newaxis], MAGENTA, YELLOW).astype(np.uint8)
    inside = np.zeros((480, 640), dtype=np.uint8)
    cv2.circle(inside, (320, 240), 60, 255, thickness=-1)
    frame[inside > 0] = shirt[inside > 0]
    return frame


def shirt_pixels(image: np.ndarray) -> int:
    """How many pixels look like the checked shirt (allowing for JPEG blur)."""
    blue, green, red = (image[..., channel].astype(int) for channel in range(3))
    magenta = (blue > 150) & (red > 150) & (green < 100)
    yellow = (green > 150) & (red > 150) & (blue < 100)
    return int((magenta | yellow).sum())


def colours(image: np.ndarray) -> set[tuple[int, int, int]]:
    return {tuple(int(v) for v in pixel) for pixel in image.reshape(-1, 3)}


def decode(encoded: str) -> np.ndarray:
    data = np.frombuffer(base64.b64decode(encoded), dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)


def leaky_mask(frame: np.ndarray) -> np.ndarray:
    """What a badly written detector might return from explain(): the camera frame itself."""
    return frame.copy()


def test_the_test_can_see_the_shirt() -> None:
    """Sanity check: under `raw`, with no mask on top, the shirt does show."""
    image = explain_image("raw", (640, 480), [], frame=textured_person_frame())
    assert shirt_pixels(image) > 1000


@pytest.mark.parametrize("live_image", ["mask", "hidden"])
@pytest.mark.parametrize("make_mask", [None, leaky_mask], ids=["no mask", "leaky mask"])
def test_no_camera_picture_under_mask_or_hidden(live_image, make_mask) -> None:
    frame = textured_person_frame()
    mask = make_mask(frame) if make_mask else None
    image = explain_image(live_image, (640, 480), DETECTIONS, frame=frame, mask=mask)
    # Only the colours the explain image draws itself: nothing from the camera.
    assert colours(image) <= {BACKGROUND_COLOUR, MASK_COLOUR, MARKER_COLOUR}
    assert shirt_pixels(image) == 0
    assert shirt_pixels(decode(encode_jpeg(image))) == 0


def test_mask_shows_the_mask_in_white() -> None:
    mask = np.zeros((480, 640), dtype=np.uint8)
    mask[100:200, 100:200] = 1  # any non-zero value counts
    image = explain_image("mask", (640, 480), [], frame=floor_frame(), mask=mask)
    assert tuple(image[75, 75]) == MASK_COLOUR
    assert tuple(image[200, 300]) == BACKGROUND_COLOUR


def test_hidden_shows_only_the_markers() -> None:
    full_mask = np.full((480, 640), 255, dtype=np.uint8)
    image = explain_image("hidden", (640, 480), DETECTIONS, frame=floor_frame(), mask=full_mask)
    assert colours(image) == {BACKGROUND_COLOUR, MARKER_COLOUR}
    assert tuple(image[120, 160]) == MARKER_COLOUR  # the dot in the middle of the ring


def test_unknown_setting_shows_no_camera_picture() -> None:
    image = explain_image("something new", (640, 480), [], frame=textured_person_frame())
    assert colours(image) == {BACKGROUND_COLOUR}


def test_blurred_leaves_no_detail() -> None:
    image = explain_image("blurred", (640, 480), [], frame=textured_person_frame())
    # Neighbouring pixels differ only a little: no edges, no checks, no faces.
    steps = (
        np.abs(np.diff(image.astype(int), axis=1)).max(),
        np.abs(np.diff(image.astype(int), axis=0)).max(),
    )
    assert max(steps) < 30
    assert shirt_pixels(image) == 0


def test_raw_shows_the_picture_with_the_mask_tinted() -> None:
    frame = floor_frame(people=[PERSON])
    mask = np.zeros((480, 640), dtype=np.uint8)
    mask[200:280, 280:360] = 255
    image = explain_image("raw", (640, 480), [], frame=frame, mask=mask)
    assert tuple(image[10, 10]) == (200, 200, 200)  # the floor as the camera sees it
    assert tuple(image[120, 160]) != tuple(cv2.resize(frame, (320, 240))[120, 160])  # tinted


@pytest.mark.parametrize(
    ("frame_size", "expected"), [((640, 480), (320, 240)), ((1920, 1080), (320, 180))]
)
def test_images_are_small_and_keep_the_camera_shape(frame_size, expected) -> None:
    frame = floor_frame(size=frame_size)
    image = explain_image("raw", frame_size, DETECTIONS, frame=frame)
    assert (image.shape[1], image.shape[0]) == expected
    assert image.shape[1] == EXPLAIN_WIDTH


def test_simulated_people_get_markers_without_a_frame() -> None:
    image = explain_image("raw", (1280, 720), DETECTIONS)
    assert image.shape == (180, 320, 3)
    assert colours(image) == {BACKGROUND_COLOUR, MARKER_COLOUR}


def test_a_mask_of_the_wrong_size_or_shape_is_coped_with() -> None:
    for mask in [np.ones((10, 10)), np.ones((480, 640, 3)), np.ones((5,)), np.zeros((0, 0))]:
        image = explain_image("mask", (640, 480), [], frame=floor_frame(), mask=mask)
        assert image.shape == (240, 320, 3)


def test_jpeg_is_small() -> None:
    image = explain_image("raw", (640, 480), DETECTIONS, frame=floor_frame(noise=20))
    assert len(encode_jpeg(image)) < 40_000
