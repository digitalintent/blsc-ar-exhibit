"""Synthetic frames for tests (SPEC.md D-2).

Draws a pretend camera view from above: a bright, empty floor with darker
round blobs where people stand, and optional blue tape marking the play
area: L-shaped marks at its corners, and optionally along its edges.
Because we choose where everything goes, tests know exactly what a
detector should find.

This is why the repository needs no camera footage: tests build their frames
here, in code.

Example:
    >>> frame = floor_frame(people=[(0.25, 0.5), (0.75, 0.5)])
    >>> frame.shape
    (480, 640, 3)
"""

from collections.abc import Sequence

import cv2
import numpy as np

Point = tuple[float, float]
"""A position in normalized image coordinates: (x, y), each 0 to 1, origin top left."""

# Colours in BGR order, as OpenCV uses.
FLOOR_COLOUR = (200, 200, 200)  # light grey floor
PERSON_COLOUR = (60, 50, 40)  # dark clothes and hair, seen from above
TAPE_COLOUR = (255, 80, 0)  # blue tape, matching the default tape_color #0050ff
BGR = tuple[int, int, int]

# Sizes as a fraction of the image width.
PERSON_RADIUS = 0.04
TAPE_LENGTH = 0.03
TAPE_THICKNESS = 0.006
# Arms of the L marks at play area corners, as a fraction of the edge's length.
PLAY_AREA_ARM = 0.12


def floor_frame(
    people: Sequence[Point] = (),
    tape_corners: Sequence[Point] = (),
    play_area: Sequence[Point] = (),
    tape_edges: bool = False,
    tape_colour: BGR = TAPE_COLOUR,
    size: tuple[int, int] = (640, 480),
    lighting: float = 1.0,
    noise: float = 0.0,
    seed: int = 0,
) -> np.ndarray:
    """A BGR frame of the floor from above.

    Args:
        people: where to draw a person (a dark disc), in normalized coordinates.
        tape_corners: where to draw an L-shaped tape mark, in normalized coordinates.
        play_area: four corners, in order round the play area. Each gets an L
            of tape whose arms run along the edges towards its neighbours, so
            a rotated or skewed area is drawn as a camera would see it.
        tape_edges: also run tape along the whole of each play area edge.
        tape_colour: the tape's colour (BGR) for `play_area`.
        size: frame width and height in pixels.
        lighting: brightness multiplier. 0.7 is a dimmer room, 1.2 a brighter one.
        noise: standard deviation of random pixel noise, in grey levels (0 to 255).
        seed: makes the noise the same every run, so tests are repeatable.
    """
    width, height = size
    frame = np.full((height, width, 3), FLOOR_COLOUR, dtype=np.uint8)
    for x, y in tape_corners:
        _draw_tape_corner(frame, x, y)
    if play_area:
        _draw_play_area(frame, play_area, tape_edges, tape_colour)
    for x, y in people:
        centre = (round(x * width), round(y * height))
        cv2.circle(frame, centre, round(PERSON_RADIUS * width), PERSON_COLOUR, thickness=-1)
    return _adjust(frame, lighting, noise, seed)


def _draw_tape_corner(frame: np.ndarray, x: float, y: float) -> None:
    """An L of tape with its corner at (x, y), its arms pointing into the image."""
    height, width = frame.shape[:2]
    corner = (round(x * width), round(y * height))
    length = round(TAPE_LENGTH * width)
    thickness = max(1, round(TAPE_THICKNESS * width))
    # Point the arms towards the middle of the image, so they stay inside it.
    across = (corner[0] + (length if x < 0.5 else -length), corner[1])
    down = (corner[0], corner[1] + (length if y < 0.5 else -length))
    cv2.line(frame, corner, across, TAPE_COLOUR, thickness)
    cv2.line(frame, corner, down, TAPE_COLOUR, thickness)


def _draw_play_area(frame: np.ndarray, corners: Sequence[Point], edges: bool, colour: BGR) -> None:
    """Tape at each corner, its arms along the edges, and optionally the whole edges."""
    height, width = frame.shape[:2]
    points = np.array([(x * width, y * height) for x, y in corners])
    thickness = max(1, round(TAPE_THICKNESS * width))
    arm = 1.0 if edges else PLAY_AREA_ARM
    for i, corner in enumerate(points):
        for neighbour in (points[i - 1], points[(i + 1) % len(points)]):
            end = corner + (neighbour - corner) * arm
            start_px = (round(corner[0]), round(corner[1]))
            end_px = (round(end[0]), round(end[1]))
            cv2.line(frame, start_px, end_px, colour, thickness)


def _adjust(frame: np.ndarray, lighting: float, noise: float, seed: int) -> np.ndarray:
    """Apply a lighting change and noise, keeping pixel values within 0 to 255."""
    pixels = frame.astype(np.float32) * lighting
    if noise > 0:
        rng = np.random.default_rng(seed)
        pixels += rng.standard_normal(frame.shape, dtype=np.float32) * noise
    return np.clip(pixels, 0, 255).astype(np.uint8)
