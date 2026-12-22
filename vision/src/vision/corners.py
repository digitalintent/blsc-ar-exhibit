"""Finding the play area's tape corners in a camera picture (SPEC.md V-7).

The play area is marked with coloured tape at its corners (and perhaps along
its edges). Staff press "Find corners" on the panel, vision answers with the
four corners, and the game uses them to line the floor up (calibration).

The steps, each one a function below:

1. **Which pixels are tape?** Convert the picture to HSV (hue, saturation,
   value), which separates "what colour" from "how bright". Keep pixels whose
   hue is close to the tape's and that are colourful and bright enough, then
   tidy the mask up.
2. **Outline the tape.** Wrap all the tape pixels in their convex hull, the
   shape a rubber band would make around them, and simplify that to four
   points. Whether the tape marks only the corners or the whole edges, the
   hull's four main points are the play area's corners.
3. **Check every corner is really there.** A real corner has tape running
   from it along both edges. If a corner is hidden (someone standing on it),
   the hull's fourth point lands somewhere else, and this check catches it.
4. **Put them in order:** top left, top right, bottom right, bottom left, as
   seen in the image, in normalized coordinates (0 to 1).

If anything fails, the answer is no corners and a plain-words reason, so
staff know what to fix. It also lists the patches of tape it did see
(`tape_marks`), which the panel flags on the camera picture: that shows which
corners were found and which one needs attention. If there are four patches
but some are small or unclear, the answer is a best guess (`best_guess`) with
a message asking staff to check it. Anything else of the tape's colour in view (a blue
bag beside the floor) can spoil the outline, so the area should be clear.

Vision only finds the corners. The game decides what they mean.
"""

from dataclasses import dataclass, field

import cv2
import numpy as np

from vision.detectors.base import as_bgr

# Tape colour matching, in OpenCV's HSV units: hue 0 to 179 (2 degrees each),
# saturation and value 0 to 255.
HUE_TOLERANCE = 15
"""How far a pixel's hue may be from the tape's: 15 units is 30 degrees either way."""
MIN_SATURATION = 90
"""Below this a pixel is too greyish to be coloured tape (the floor is light grey)."""
MIN_VALUE = 60
"""Below this a pixel is too dark to tell its colour (shadows, dark clothes)."""
GREY_TAPE = 60
"""A tape colour less saturated than this is black, white or grey: match brightness instead."""

MIN_PIECE = 0.0002
"""Tape pieces smaller than this fraction of the image are specks, ignored."""
MIN_AREA = 0.02
"""The play area must cover at least this fraction of the image."""
EDGE_CHECK = (0.006, 0.012, 0.018)
"""How far along each edge (as a fraction of the image diagonal) to look for tape."""
JOIN = 0.05
"""Pieces of tape closer than this fraction of the image width are one patch."""

# For `tape_marks`, which describes the tape seen when corners aren't found.
SMALL_PIECE = MIN_PIECE / 4
"""Pieces from this size up to MIN_PIECE are reported as "small"."""
L_MAX_FILL = 0.75
"""An L of tape fills less than this share of its hull. A strip or a bag fills nearly all."""
L_MIN_TAPED = 0.7
"""Tape must run along at least this share of both arms of an L..."""
L_MAX_GAP_TAPED = 0.6
"""...and at most this share of the line between the arms' ends."""
L_MAX_SPAN = 0.4
"""A patch wider or taller than this fraction of the image is tape along an edge."""
MAX_MARKS = 12
"""The most marks reported (the contract's limit)."""


GUESS_MESSAGE = (
    "Best guess: some of the tape is small or unclear. Check each corner sits on its tape."
)


@dataclass
class TapeMark:
    """A patch of tape colour seen, in normalized coordinates.

    `kind` is "corner" (a clear corner), "unclear" (not corner-shaped) or
    "small" (too small to count).
    """

    x: float
    y: float
    kind: str


@dataclass
class CornersResult:
    """Four corners in TL, TR, BR, BL order, or None and the reason why not."""

    corners: list[list[float]] | None
    message: str | None = None
    marks: list[TapeMark] = field(default_factory=list)
    """The tape that was seen, when there are no corners or they are a best guess."""


def find_corners(frame: np.ndarray, tape_color: str) -> CornersResult:
    """Find the play area's four tape corners in a BGR frame.

    `tape_color` is the `tape_color` setting, a hex colour like "#0050ff".
    """
    frame = as_bgr(frame)
    height, width = frame.shape[:2]
    mask = tape_mask(frame, tape_color)
    pieces = tape_pieces(mask)
    if not pieces:
        return CornersResult(None, f"No tape of colour {tape_color} in view.", tape_marks(mask, []))

    hull = cv2.convexHull(np.vstack(pieces))
    quad = simplify_to_four(hull)
    corners = [] if quad is None else clockwise_from_top_left(quad, width, height)
    confirmed = [i for i in range(len(corners)) if has_tape_along_both_edges(mask, corners, i)]

    if len(confirmed) < 4:
        marks = tape_marks(mask, [corners[i] for i in confirmed])
        guess = best_guess(mask, marks)
        if guess is not None:
            return CornersResult(guess, GUESS_MESSAGE, marks)
        return CornersResult(None, missing_corners_message(mask, len(confirmed)), marks)
    if cv2.contourArea(np.array(corners, dtype=np.float32)) < MIN_AREA * width * height:
        return CornersResult(
            None,
            "The tape found is too small to be the play area. Is the whole floor in view?",
            tape_marks(mask, corners),
        )
    normalized = [[round(x / width, 4), round(y / height, 4)] for x, y in corners]
    return CornersResult(normalized)


def tape_mask(frame: np.ndarray, tape_color: str) -> np.ndarray:
    """White (255) where a pixel looks like tape of this colour, black elsewhere."""
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    hue, saturation, value = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    tape_hue, tape_saturation, tape_value = hex_to_hsv(tape_color)
    if tape_saturation < GREY_TAPE:
        # Black, white or grey tape has no hue to go by: look for greyish
        # pixels about as bright as the tape.
        matches = (saturation < GREY_TAPE) & (np.abs(value.astype(int) - tape_value) < 50)
    else:
        # Hue goes round in a circle (red is at both 0 and 179), so measure
        # the distance the short way round.
        distance = np.abs(hue.astype(int) - tape_hue)
        distance = np.minimum(distance, 180 - distance)
        matches = (
            (distance <= HUE_TOLERANCE) & (saturation >= MIN_SATURATION) & (value >= MIN_VALUE)
        )
    mask = matches.astype(np.uint8) * 255
    # Tidy up: opening removes lone specks, closing fills small gaps in the tape.
    small = np.ones((3, 3), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, small)
    return cv2.morphologyEx(mask, cv2.MORPH_CLOSE, small)


def hex_to_hsv(color: str) -> tuple[int, int, int]:
    """'#0050ff' -> its hue, saturation and value in OpenCV's units."""
    red, green, blue = (int(color[i : i + 2], 16) for i in (1, 3, 5))
    pixel = np.array([[[blue, green, red]]], dtype=np.uint8)
    hue, saturation, value = cv2.cvtColor(pixel, cv2.COLOR_BGR2HSV)[0, 0]
    return int(hue), int(saturation), int(value)


def tape_pieces(mask: np.ndarray) -> list[np.ndarray]:
    """Outlines of the separate pieces of tape, ignoring specks."""
    height, width = mask.shape
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return [c for c in contours if cv2.contourArea(c) >= MIN_PIECE * width * height]


def simplify_to_four(hull: np.ndarray) -> np.ndarray | None:
    """Simplify the hull to four points, or None if it doesn't have four main points.

    `approxPolyDP` drops points that lie within a tolerance of a straight
    line. We raise the tolerance a little at a time until four points remain.
    """
    perimeter = cv2.arcLength(hull, closed=True)
    for fraction in np.arange(0.005, 0.2, 0.005):
        simpler = cv2.approxPolyDP(hull, fraction * perimeter, closed=True)
        if len(simpler) == 4:
            return simpler.reshape(4, 2).astype(float)
        if len(simpler) < 4:
            return None  # a triangle or less: a corner is missing
    return None


def clockwise_from_top_left(points: np.ndarray, width: int, height: int) -> list[list[float]]:
    """Order four points TL, TR, BR, BL, as seen in the image.

    Sorting by angle around their middle goes round clockwise on screen
    (y points down). Then start from the point nearest the image's top left.
    """
    centre = points.mean(axis=0)
    angles = np.arctan2(points[:, 1] - centre[1], points[:, 0] - centre[0])
    ordered = points[np.argsort(angles)]
    nearness_to_top_left = ordered[:, 0] / width + ordered[:, 1] / height
    start = int(np.argmin(nearness_to_top_left))
    return np.roll(ordered, -start, axis=0).tolist()


def has_tape_along_both_edges(mask: np.ndarray, corners: list[list[float]], i: int) -> bool:
    """True if tape runs from corner i towards both of its neighbours.

    Looks at a few points a short way along each edge. The mask is widened
    a little first, because the corner found is the tape's outer edge.
    """
    height, width = mask.shape
    widen = max(3, round(0.012 * width)) | 1  # an odd size, about 1% of the width
    wide = cv2.dilate(mask, np.ones((widen, widen), np.uint8))
    diagonal = float(np.hypot(width, height))
    corner = np.array(corners[i])
    for neighbour in (corners[i - 1], corners[(i + 1) % 4]):
        direction = np.array(neighbour) - corner
        direction /= np.linalg.norm(direction) or 1
        for distance in EDGE_CHECK:
            x, y = np.round(corner + direction * distance * diagonal).astype(int)
            if not (0 <= x < width and 0 <= y < height) or not wide[y, x]:
                return False
    return True


def tape_marks(mask: np.ndarray, confirmed: list[list[float]]) -> list[TapeMark]:
    """Describe each patch of tape seen, clear corners first.

    Each patch is judged by its own shape. The outline of the whole play area
    can't be trusted here: with a corner missing, or a blue bag in view, it
    joins up the wrong points. Tape running along whole edges is the
    exception, as it is one big patch, so for that we use `confirmed`: the
    outline's corners (in pixels) with tape along both edges.
    """
    height, width = mask.shape
    patches = joined_patches(mask)
    pieces: dict[int, list[np.ndarray]] = {}
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for contour in contours:
        if cv2.contourArea(contour) >= SMALL_PIECE * width * height:
            x, y = contour[0, 0]
            pieces.setdefault(int(patches[y, x]), []).append(contour)

    found: list[tuple[float, float, str]] = []
    biggest_first = sorted(
        pieces.items(), key=lambda item: -sum(cv2.contourArea(part) for part in item[1])
    )
    for patch, parts in biggest_first:
        points = np.vstack(parts).reshape(-1, 2)
        x, y = points.mean(axis=0)
        across, down = np.ptp(points, axis=0)
        if max(cv2.contourArea(part) for part in parts) < MIN_PIECE * width * height:
            found.append((x, y, "small"))
        elif across > L_MAX_SPAN * width or down > L_MAX_SPAN * height:
            on_patch = [(cx, cy) for cx, cy in confirmed if patches[round(cy), round(cx)] == patch]
            found += [(cx, cy, "corner") for cx, cy in on_patch] or [(x, y, "unclear")]
        elif (corner := l_corner(parts, mask)) is not None:
            found.append((*corner, "corner"))
        else:
            found.append((x, y, "unclear"))
    # The surest first. Sorting is stable, so within each kind the biggest stay first.
    found.sort(key=lambda mark: ("corner", "unclear", "small").index(mark[2]))
    return [
        TapeMark(round(float(x) / width, 4), round(float(y) / height, 4), kind)
        for x, y, kind in found[:MAX_MARKS]
    ]


def best_guess(mask: np.ndarray, marks: list[TapeMark]) -> list[list[float]] | None:
    """Four corners made from the surest patches of tape, or None if that makes no sense.

    From a camera at an angle, tape at the far end looks small and squashed,
    so it can fail the strict checks though it is plainly there. Staff look
    at the corners before accepting them, so a good guess beats no answer.
    """
    height, width = mask.shape
    kinds = [mark.kind for mark in marks]
    still_needed = 4 - kinds.count("corner")
    if len(marks) < 4 or still_needed < 0:
        return None  # too few patches, or too many clear corners
    if still_needed > 0 and kinds.count("unclear") > still_needed:
        return None  # no way to tell which of the unclear patches are corners
    chosen = marks[:4]
    patches = joined_patches(mask)
    tape_ys, tape_xs = np.nonzero(mask)
    middle = np.mean([(mark.x * width, mark.y * height) for mark in chosen], axis=0)
    points = []
    for mark in chosen:
        x, y = mark.x * width, mark.y * height
        if mark.kind != "corner":
            # The play area's corner is the outermost point of the patch.
            # The mark is the patch's middle, which can fall between its pieces,
            # so look up the patch from the nearest tape.
            nearest = int(np.argmin((tape_xs - x) ** 2 + (tape_ys - y) ** 2))
            patch = patches[tape_ys[nearest], tape_xs[nearest]]
            ys, xs = np.nonzero((patches == patch) & (mask > 0))
            outermost = int(np.argmax((xs - middle[0]) ** 2 + (ys - middle[1]) ** 2))
            x, y = xs[outermost], ys[outermost]
        points.append((float(x), float(y)))
    quad = np.array(points, dtype=np.float32)
    if len(cv2.convexHull(quad)) < 4:
        return None  # one is inside the others, so they can't be four corners
    if cv2.contourArea(cv2.convexHull(quad)) < MIN_AREA * width * height:
        return None
    ordered = clockwise_from_top_left(quad.astype(float), width, height)
    return [[round(x / width, 4), round(y / height, 4)] for x, y in ordered]


def l_corner(parts: list[np.ndarray], mask: np.ndarray) -> tuple[float, float] | None:
    """Where the arms of an L of tape meet, or None if the patch isn't an L.

    Fit the smallest triangle round the patch. For an L, tape runs along two
    of its sides (the arms) and the third side crosses the gap between the
    arms' ends. The corner is where the two taped sides meet. This works
    however much the camera's angle has squashed or stretched the L.
    """
    points = np.vstack(parts)
    hull = cv2.convexHull(points)
    hull_area = cv2.contourArea(hull)
    if hull_area == 0 or sum(cv2.contourArea(p) for p in parts) > L_MAX_FILL * hull_area:
        return None  # a strip or a solid shape
    _, triangle = cv2.minEnclosingTriangle(hull)
    if triangle is None:
        return None
    triangle = triangle.reshape(3, 2)
    # Side i is the one opposite point i.
    taped = [share_taped(mask, triangle[(i + 1) % 3], triangle[(i + 2) % 3]) for i in range(3)]
    corner = int(np.argmin(taped))
    if min(taped[corner - 1], taped[corner - 2]) < L_MIN_TAPED or taped[corner] > L_MAX_GAP_TAPED:
        return None
    # The triangle can stick out a little, so use the nearest actual tape.
    outline = hull.reshape(-1, 2)
    x, y = outline[np.argmin(np.linalg.norm(outline - triangle[corner], axis=1))]
    return float(x), float(y)


def share_taped(mask: np.ndarray, start: np.ndarray, end: np.ndarray) -> float:
    """How much of the line from start to end has tape on or right beside it, 0 to 1."""
    height, width = mask.shape
    near = max(2, round(0.003 * width))
    hits = 0
    steps = np.linspace(0.05, 0.95, 19)
    for step in steps:
        x, y = np.round(start + (end - start) * step).astype(int)
        beside = mask[
            max(0, y - near) : max(0, y + near + 1), max(0, x - near) : max(0, x + near + 1)
        ]
        hits += bool(beside.any())
    return hits / len(steps)


def joined_patches(mask: np.ndarray) -> np.ndarray:
    """Number the separate patches of tape: pieces close together share a number."""
    join = max(3, round(JOIN * mask.shape[1]))
    return cv2.connectedComponents(cv2.dilate(mask, np.ones((join, join), np.uint8)))[1]


def missing_corners_message(mask: np.ndarray, confirmed: int) -> str:
    """Explain why four corners weren't found, in words staff can act on.

    Counts the separate patches of tape (pieces close together count as one)
    as another guess at how many corners are visible, since a missing corner
    can also spoil the check on its neighbours.
    """
    patches = int(joined_patches(mask).max())
    if patches > 4 and confirmed < 3:
        return (
            "Found tape-coloured patches that don't make four clear corners. "
            "Is something else of that colour in view?"
        )
    seen = min(3, max(confirmed, patches))
    plural = "corner" if seen == 1 else "corners"
    return f"Found tape in only {seen} {plural}. Is a corner covered or out of view?"
