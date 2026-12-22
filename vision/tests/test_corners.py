"""Tape corner finding tests (SPEC.md V-7), on synthetic frames."""

import math

import cv2
import numpy as np
import pytest

from vision.corners import (
    GUESS_MESSAGE,
    TapePatch,
    best_guess,
    find_corners,
    hex_to_hsv,
)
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


def test_a_partly_covered_corner_is_only_ever_a_guess() -> None:
    # Someone standing on the bottom left corner, with the ends of its L showing.
    result = find_corners(floor_frame(play_area=SQUARE, people=[(0.15, 0.85)]), BLUE)
    assert result.message == GUESS_MESSAGE
    assert_marks(marks_of(result, "corner"), SQUARE[:3])
    assert len(marks_of(result, "unclear")) == 1


def test_a_hidden_corner_with_taped_edges_gives_no_corners_and_says_why() -> None:
    # Someone standing on the bottom left corner.
    frame = floor_frame(play_area=SQUARE, tape_edges=True, people=[(0.15, 0.85)])
    result = find_corners(frame, BLUE)
    assert result.corners is None
    assert result.message == "Found only 3 clear corners. Is a corner covered or out of view?"


def test_a_corner_out_of_view_gives_no_corners() -> None:
    frame = floor_frame(tape_corners=SQUARE[:3])
    result = find_corners(frame, BLUE)
    assert result.corners is None
    assert result.message is not None and "only 3 clear corners" in result.message


def test_a_single_corner_says_one_corner() -> None:
    result = find_corners(floor_frame(tape_corners=SQUARE[:1]), BLUE)
    assert result.corners is None
    assert result.message is not None and "only 1 clear corner." in result.message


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


# --- The tape seen when corners aren't found ---


def marks_of(result, kind: str) -> list[Point]:
    return [(m.x, m.y) for m in result.marks if m.kind == kind]


def assert_marks(found: list[Point], expected: list[Point]) -> None:
    assert len(found) == len(expected), found
    for ex, ey in expected:
        assert any(abs(x - ex) < 0.02 and abs(y - ey) < 0.02 for x, y in found), (found, expected)


@pytest.mark.parametrize("hidden", range(4))
def test_a_hidden_corner_still_marks_the_other_three(hidden: int) -> None:
    # The view from a camera on a ladder: the far edge looks shorter.
    corners = [(0.3, 0.2), (0.7, 0.2), (0.9, 0.85), (0.1, 0.85)]
    frame = floor_frame(play_area=corners, size=(1280, 720))
    x, y = corners[hidden]
    cv2.rectangle(
        frame,
        (int(x * 1280) - 90, int(y * 720) - 90),
        (int(x * 1280) + 90, int(y * 720) + 90),
        (200, 200, 200),
        thickness=-1,
    )
    result = find_corners(frame, BLUE)
    # If the ends of the hidden L still show, it may be a guess, but never a sure answer.
    assert result.corners is None or result.message == GUESS_MESSAGE
    assert_marks(marks_of(result, "corner"), [c for i, c in enumerate(corners) if i != hidden])


def test_a_taped_outline_with_a_hidden_corner_marks_real_corners_only() -> None:
    frame = floor_frame(play_area=SQUARE, tape_edges=True, people=[SQUARE[3]])
    for x, y in marks_of(find_corners(frame, BLUE), "corner"):
        assert any(abs(x - cx) < 0.02 and abs(y - cy) < 0.02 for cx, cy in SQUARE[:3])


def test_a_bag_of_the_tape_colour_is_marked_unclear() -> None:
    frame = floor_frame(play_area=SQUARE, size=(1280, 720))
    cv2.rectangle(frame, (20, 330), (90, 400), (255, 80, 0), thickness=-1)
    result = find_corners(frame, BLUE)
    # The four clear corners are offered, without the bag.
    assert_corners(result.corners, SQUARE)
    assert result.message == GUESS_MESSAGE
    assert_marks(marks_of(result, "corner"), SQUARE)
    assert_marks(marks_of(result, "unclear"), [(55 / 1280, 365 / 720)])


def test_a_scrap_of_tape_is_marked_small() -> None:
    frame = floor_frame(tape_corners=SQUARE[:3], size=(1280, 720))
    cv2.rectangle(frame, (190, 606), (199, 615), (255, 80, 0), thickness=-1)
    result = find_corners(frame, BLUE)
    assert_marks(marks_of(result, "corner"), SQUARE[:3])
    assert_marks(marks_of(result, "small"), [(0.152, 0.848)])
    # It's in the right place for the fourth corner, so it's offered as a guess.
    assert_corners(result.corners, SQUARE)
    assert result.message == GUESS_MESSAGE


def test_small_tape_at_the_far_end_is_a_best_guess() -> None:
    # From a ladder, the far corners look small: seen, but under the size limit.
    far, near = [(0.25, 0.1), (0.75, 0.1)], [(0.88, 0.9), (0.1, 0.9)]
    frame = floor_frame(tape_corners=near, size=(1280, 720))
    for (x, y), inwards in zip(far, (1, -1), strict=True):
        px, py = round(x * 1280), round(y * 720)
        cv2.rectangle(frame, (px, py), (px + 14 * inwards, py + 3), (255, 80, 0), thickness=-1)
        cv2.rectangle(frame, (px, py), (px + 3 * inwards, py + 9), (255, 80, 0), thickness=-1)
    result = find_corners(frame, BLUE)
    assert len(marks_of(result, "small")) == 2
    assert_corners(result.corners, far + near)
    assert result.message == GUESS_MESSAGE


def test_no_guess_when_a_patch_is_inside_the_others() -> None:
    frame = floor_frame(tape_corners=SQUARE[:3], size=(1280, 720))
    cv2.rectangle(frame, (780, 280), (789, 289), (255, 80, 0), thickness=-1)
    assert find_corners(frame, BLUE).corners is None


def test_no_guess_when_too_many_patches_could_be_corners() -> None:
    def patch(x: float, y: float, kind: str) -> TapePatch:
        return TapePatch(x, y, kind, np.array([[x, y]]))

    clear = [patch(100, 100, "corner"), patch(900, 100, "corner")]
    unclear = [patch(x, 600, "unclear") for x in (100, 500, 900)]
    assert best_guess(clear + unclear, 1280, 720) is None
    assert best_guess(clear + [unclear[0], unclear[2]], 1280, 720) is not None


def test_four_small_marks_are_a_best_guess() -> None:
    # A camera far away: every mark is under the size limit.
    frame = floor_frame(size=(1280, 720))
    for x, y in SQUARE:
        px, py = round(x * 1280), round(y * 720)
        frame[py - 5 : py + 5, px - 5 : px + 5] = (255, 80, 0)
    result = find_corners(frame, BLUE)
    assert_corners(result.corners, SQUARE)
    assert result.message == GUESS_MESSAGE


def test_the_message_counts_clear_corners_and_other_tape_separately() -> None:
    frame = floor_frame(tape_corners=SQUARE[:2], size=(1280, 720))
    frame[608:617, 190:199] = (255, 80, 0)
    message = find_corners(frame, BLUE).message
    assert message is not None
    assert message.startswith("Found only 2 clear corners and 1 small or unclear patch of tape.")


def test_a_straight_strip_of_tape_is_not_a_corner() -> None:
    frame = floor_frame(tape_corners=SQUARE[:2], size=(1280, 720))
    cv2.line(frame, (900, 600), (1010, 640), (255, 80, 0), thickness=8)
    result = find_corners(frame, BLUE)
    assert_marks(marks_of(result, "corner"), SQUARE[:2])
    assert_marks(marks_of(result, "unclear"), [(955 / 1280, 620 / 720)])


def test_no_marks_when_all_four_are_found() -> None:
    assert find_corners(floor_frame(play_area=SQUARE), BLUE).marks == []


def test_marks_stay_within_the_contract_limit() -> None:
    frame = floor_frame(size=(1280, 720))
    for row in range(5):  # 15 squares in a triangle, so the outline isn't a play area
        for column in range(row + 1):
            x, y = 60 + 200 * column, 60 + 140 * row
            cv2.rectangle(frame, (x, y), (x + 40, y + 40), (255, 80, 0), thickness=-1)
    result = find_corners(frame, BLUE)
    assert result.corners is None
    assert len(result.marks) == 12


def test_hex_to_hsv() -> None:
    hue, saturation, value = hex_to_hsv("#0050ff")
    assert 105 <= hue <= 112  # blue is around 220 degrees, 110 in OpenCV's half-degrees
    assert saturation == 255 and value == 255
