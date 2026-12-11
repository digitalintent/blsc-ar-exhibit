"""The synthetic frame generator draws what tests ask for (SPEC.md D-2)."""

import numpy as np

from vision.synthetic import FLOOR_COLOUR, PERSON_COLOUR, TAPE_COLOUR, floor_frame


def test_empty_floor_is_one_colour() -> None:
    frame = floor_frame(size=(320, 240))
    assert frame.shape == (240, 320, 3)
    assert (frame == FLOOR_COLOUR).all()


def test_people_are_drawn_where_asked() -> None:
    frame = floor_frame(people=[(0.25, 0.75)], size=(400, 200))
    assert frame[150, 100].tolist() == list(PERSON_COLOUR)
    assert frame[50, 300].tolist() == list(FLOOR_COLOUR)


def test_tape_corners_are_drawn_where_asked() -> None:
    frame = floor_frame(tape_corners=[(0.1, 0.1)], size=(400, 400))
    assert frame[40, 40].tolist() == list(TAPE_COLOUR)


def test_lighting_scales_brightness() -> None:
    dim = floor_frame(lighting=0.5)
    assert dim[0, 0].tolist() == [100, 100, 100]


def test_noise_is_repeatable_with_the_same_seed() -> None:
    first = floor_frame(noise=10, seed=3)
    assert np.array_equal(first, floor_frame(noise=10, seed=3))
    assert not np.array_equal(first, floor_frame(noise=10, seed=4))


PLAY_AREA = [(0.1, 0.1), (0.9, 0.1), (0.9, 0.9), (0.1, 0.9)]


def test_play_area_tape_runs_along_the_edges() -> None:
    marks = floor_frame(play_area=PLAY_AREA, size=(400, 400))
    assert marks[40, 50].tolist() == list(TAPE_COLOUR), "an arm of the top left L"
    assert marks[40, 200].tolist() == list(FLOOR_COLOUR), "no tape mid-edge"
    edges = floor_frame(play_area=PLAY_AREA, tape_edges=True, size=(400, 400))
    assert edges[40, 200].tolist() == list(TAPE_COLOUR), "tape all along the edge"


def test_play_area_tape_can_be_another_colour() -> None:
    red = (0, 0, 220)
    frame = floor_frame(play_area=PLAY_AREA, tape_colour=red)
    assert (frame == red).all(axis=2).any()
    assert not (frame == TAPE_COLOUR).all(axis=2).any()
