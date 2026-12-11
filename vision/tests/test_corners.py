"""Tape corner finding tests (SPEC.md V-7), on synthetic frames."""

import math

import numpy as np
import pytest

from vision.corners import find_corners, hex_to_hsv
from vision.synthetic import Point, floor_frame

BLUE = "#0050ff"  # the default tape_color, and the synthetic tape's colour
SQUARE = [(0.15, 0.15), (0.85, 0.15), (0.85, 0.85), (0.15, 0.85)]  # TL, TR, BR, BL
TOLERANCE = 0.015  # 1.5% of the image: the tape's own width is about 0.6%


def rotated(points: list[Point], degrees: float) -> list[Point]:
    """The points turned about the image centre (clockwise on screen)."""
    angle = math.radians(degrees)
    cos, sin = math.cos(angle), math.sin(angle)
    return [
        (0.5 + (x - 0.5) * cos - (y - 0.5) * sin, 0.5 + (x - 0.5) * sin + (y - 0.5) * cos)
        for x, y in points
    ]


def assert_corners(found: list[list[float]] | None, expected: list[Point]) -> None:
    assert found is not None
    assert len(found) == 4
    for (x, y), (ex, ey) in zip(found, expected, strict=True):
        assert abs(x - ex) < TOLERANCE and abs(y - ey) < TOLERANCE, (found, expected)


@pytest.mark.parametrize("size", [(640, 480), (1280, 720)])
@pytest.mark.parametrize("edges", [False, True], ids=["corner marks", "taped edges"])
def test_straight_on(size: tuple[int, int], edges: bool) -> None:
    result = find_corners(floor_frame(play_area=SQUARE, tape_edges=edges, size=size), BLUE)
    assert result.message is None
    assert_corners(result.corners, SQUARE)


@pytest.mark.parametrize("degrees", [-30, -10, 10, 20, 35])
def test_rotated(degrees: float) -> None:
    corners = rotated(SQUARE, degrees)
    result = find_corners(floor_frame(play_area=corners), BLUE)
    # Whatever the rotation, the first corner is the one nearest the image's
    # top left, and they go round clockwise.
    start = min(range(4), key=lambda i: corners[i][0] + corners[i][1])
    assert_corners(result.corners, corners[start:] + corners[:start])


@pytest.mark.parametrize(
    "corners",
    [
        [(0.3, 0.2), (0.7, 0.2), (0.9, 0.85), (0.1, 0.85)],  # camera tilted: far edge looks shorter
        [(0.1, 0.1), (0.8, 0.2), (0.9, 0.9), (0.2, 0.75)],  # lopsided
    ],
    ids=["trapezoid", "lopsided"],
)
def test_perspective_skewed(corners: list[Point]) -> None:
    assert_corners(find_corners(floor_frame(play_area=corners), BLUE).corners, corners)


def test_order_does_not_depend_on_how_the_tape_was_drawn() -> None:
    backwards = list(reversed(SQUARE))  # BL, BR, TR, TL
    assert_corners(find_corners(floor_frame(play_area=backwards), BLUE).corners, SQUARE)


def test_people_near_the_tape_do_not_matter() -> None:
    people = [(0.5, 0.22), (0.25, 0.3), (0.78, 0.75), (0.05, 0.5), (0.5, 0.5)]
    frame = floor_frame(play_area=SQUARE, people=people)
    assert_corners(find_corners(frame, BLUE).corners, SQUARE)


@pytest.mark.parametrize("edges", [False, True], ids=["corner marks", "taped edges"])
def test_a_hidden_corner_gives_no_corners_and_says_why(edges: bool) -> None:
    # Someone standing on the bottom left corner.
    frame = floor_frame(play_area=SQUARE, tape_edges=edges, people=[(0.15, 0.85)])
    result = find_corners(frame, BLUE)
    assert result.corners is None
    assert result.message == "Found tape in only 3 corners. Is a corner covered or out of view?"


def test_a_corner_out_of_view_gives_no_corners() -> None:
    frame = floor_frame(tape_corners=SQUARE[:3])
    result = find_corners(frame, BLUE)
    assert result.corners is None
    assert result.message is not None and "only 3 corners" in result.message


def test_a_single_corner_says_one_corner() -> None:
    result = find_corners(floor_frame(tape_corners=SQUARE[:1]), BLUE)
    assert result.corners is None
    assert result.message is not None and "only 1 corner." in result.message


def test_no_tape_says_so() -> None:
    result = find_corners(floor_frame(people=[(0.5, 0.5)]), BLUE)
    assert result.corners is None
    assert result.message == "No tape of colour #0050ff in view."


def test_tape_of_another_colour_is_not_found() -> None:
    red_tape = (0, 0, 220)  # BGR
    frame = floor_frame(play_area=SQUARE, tape_colour=red_tape)
    assert find_corners(frame, BLUE).message == "No tape of colour #0050ff in view."
    # ...but it is when the setting says the tape is red.
    assert_corners(find_corners(frame, "#dc0000").corners, SQUARE)


def test_tape_colour_matching_wraps_round_at_red() -> None:
    # Red sits at both ends of the hue circle: a slightly purple red tape still
    # matches a slightly orange red setting.
    purple_red = (60, 0, 230)  # BGR
    frame = floor_frame(play_area=SQUARE, tape_colour=purple_red)
    assert_corners(find_corners(frame, "#e61e00").corners, SQUARE)


def test_dark_clothes_are_not_mistaken_for_blue_tape() -> None:
    # The synthetic people are dark and slightly blue.
    frame = floor_frame(people=[(0.3, 0.3), (0.7, 0.7)])
    assert find_corners(frame, BLUE).corners is None


def test_black_tape_on_a_light_floor() -> None:
    frame = floor_frame(play_area=SQUARE, tape_colour=(20, 20, 20))
    assert_corners(find_corners(frame, "#141414").corners, SQUARE)


@pytest.mark.parametrize("noise", [10, 25])
def test_noise_and_dim_light(noise: float) -> None:
    frame = floor_frame(play_area=SQUARE, noise=noise, lighting=0.8)
    assert_corners(find_corners(frame, BLUE).corners, SQUARE)


def test_a_small_tape_square_is_not_a_play_area() -> None:
    tiny = [(0.45, 0.45), (0.55, 0.45), (0.55, 0.55), (0.45, 0.55)]
    result = find_corners(floor_frame(play_area=tiny, tape_edges=True), BLUE)
    assert result.corners is None
    assert result.message is not None and "too small" in result.message


def test_grey_and_four_channel_frames_do_not_crash() -> None:
    grey = np.full((120, 160), 200, np.uint8)
    assert find_corners(grey, BLUE).corners is None
    four = np.full((120, 160, 4), 200, np.uint8)
    assert find_corners(four, BLUE).corners is None


def test_hex_to_hsv() -> None:
    hue, saturation, value = hex_to_hsv("#0050ff")
    assert 105 <= hue <= 112  # blue is around 220 degrees, 110 in OpenCV's half-degrees
    assert saturation == 255 and value == 255
