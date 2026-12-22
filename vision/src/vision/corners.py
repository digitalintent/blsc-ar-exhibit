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

If that fails, step back and look at each patch of tape on its own
(`tape_patches`). From a camera at an angle, tape at the far end looks small and
squashed, so it can fail step 3 though it is plainly there. If there are four
likely patches, the answer is a best guess (`best_guess`) with a message asking
staff to check it. Otherwise the answer is no corners and a plain-words reason.
Either way it lists the tape that was seen, which the panel flags on the camera
picture, so staff know which corner needs attention.

Anything else of the tape's colour in view (a blue bag beside the floor) can
spoil the outline, so the area should be clear.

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

# For `tape_patches`, which looks at each patch of tape when the outline doesn't work.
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
class TapePatch:
    """A patch of tape while we work on it, in pixels."""

    x: float
    y: float
    kind: str
    outline: np.ndarray
    """Points around the edge of the patch."""


@dataclass
class CornersResult:
    """Four corners in TL, TR, BR, BL order, or None and the reason why not."""

    corners: list[list[float]] | None
    message: str | None = None
    """Why there are no corners, or a warning that they are a best guess."""
    marks: list[TapeMark] = field(default_factory=list)
    """The tape that was seen, when there are no corners or they are a best guess."""


def find_corners(frame: np.ndarray, tape_color: str) -> CornersResult:
    """Find the play area's four tape corners in a BGR frame.

    `tape_color` is the `tape_color` setting, a hex colour like "#0050ff".
    """
    frame = as_bgr(frame)
    height, width = frame.shape[:2]
    mask = tape_mask(frame, tape_color)
    corners = outline_corners(mask)
    confirmed = [
        corner for i, corner in enumerate(corners) if has_tape_along_both_edges(mask, corners, i)
    ]
    big_enough = is_big_enough(corners, width, height)
    if len(confirmed) == 4 and big_enough:
        return CornersResult(normalized(corners, width, height))

    patches = tape_patches(mask, confirmed)
    marks = [
        TapeMark(round(patch.x / width, 4), round(patch.y / height, 4), patch.kind)
        for patch in patches[:MAX_MARKS]
    ]
    if not patches:
        return CornersResult(None, f"No tape of colour {tape_color} in view.")
    if len(confirmed) == 4:
        reason = "The tape found is too small to be the play area. Is the whole floor in view?"
        return CornersResult(None, reason, marks)
    guess = best_guess(patches, width, height)
    if guess is None:
        return CornersResult(None, missing_corners_message(patches), marks)
    return CornersResult(normalized(guess, width, height), GUESS_MESSAGE, marks)


def normalized(corners: list[list[float]], width: int, height: int) -> list[list[float]]:
    """Pixels to normalized coordinates (0 to 1)."""
    return [[round(x / width, 4), round(y / height, 4)] for x, y in corners]


def is_big_enough(corners: list[list[float]], width: int, height: int) -> bool:
    """True if the corners enclose enough of the picture to be the play area."""
    if len(corners) < 4:
        return False
    return cv2.contourArea(np.array(corners, dtype=np.float32)) >= MIN_AREA * width * height


def outline_corners(mask: np.ndarray) -> list[list[float]]:
    """The four main points of the outline round all the tape, in order, or an empty list."""
    pieces = tape_pieces(mask, MIN_PIECE)
    if not pieces:
        return []
    quad = simplify_to_four(cv2.convexHull(np.vstack(pieces)))
    height, width = mask.shape
    return [] if quad is None else clockwise_from_top_left(quad, width, height)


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


def tape_pieces(mask: np.ndarray, smallest: float) -> list[np.ndarray]:
    """Outlines of the separate pieces of tape, at least `smallest` (a share of the image)."""
    height, width = mask.shape
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return [c for c in contours if cv2.contourArea(c) >= smallest * width * height]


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


def tape_patches(mask: np.ndarray, confirmed: list[list[float]]) -> list[TapePatch]:
    """Every patch of tape seen, the surest first: corner, unclear, then small.

    Each patch is judged by its own shape. The outline of the whole play area
    can't be trusted here: with a corner missing, or a blue bag in view, it
    joins up the wrong points. Tape running along whole edges is the
    exception, as it is one big patch, so for that we use `confirmed`: the
    outline's corners (in pixels) with tape along both edges.
    """
    height, width = mask.shape
    # Number the patches: pieces close together share a number.
    join = max(3, round(JOIN * width))
    numbers = cv2.connectedComponents(cv2.dilate(mask, np.ones((join, join), np.uint8)))[1]
    groups: dict[int, list[np.ndarray]] = {}
    for piece in tape_pieces(mask, SMALL_PIECE):
        x, y = piece[0, 0]
        groups.setdefault(int(numbers[y, x]), []).append(piece)

    def area(pieces: list[np.ndarray]) -> float:
        return sum(cv2.contourArea(piece) for piece in pieces)

    found: list[TapePatch] = []
    for number, pieces in sorted(groups.items(), key=lambda group: -area(group[1])):
        outline = np.vstack(pieces).reshape(-1, 2)
        across, down = np.ptp(outline, axis=0)
        corners: list[tuple[float, float]] = []
        kind = "unclear"
        if max(cv2.contourArea(piece) for piece in pieces) < MIN_PIECE * width * height:
            kind = "small"
        elif across > L_MAX_SPAN * width or down > L_MAX_SPAN * height:
            corners = [(x, y) for x, y in confirmed if numbers[round(y), round(x)] == number]
        elif (corner := l_corner(pieces, mask)) is not None:
            corners = [corner]
        if corners:
            found += [TapePatch(x, y, "corner", outline) for x, y in corners]
        else:
            x, y = outline.mean(axis=0)
            found.append(TapePatch(float(x), float(y), kind, outline))
    # Sorting is stable, so within each kind the biggest stay first.
    return sorted(found, key=lambda patch: ("corner", "unclear", "small").index(patch.kind))


def best_guess(patches: list[TapePatch], width: int, height: int) -> list[list[float]] | None:
    """Four corners (in pixels) from the four surest patches, or None if that makes no sense.

    Staff look at the corners before accepting them, so a good guess beats no answer.
    """
    kinds = [patch.kind for patch in patches]
    still_needed = 4 - kinds.count("corner")
    if len(patches) < 4 or still_needed < 0:
        return None  # too few patches, or too many clear corners
    if still_needed > 0 and kinds.count("unclear") > still_needed:
        return None  # no way to tell which of the unclear patches are corners
    # If there are more small patches than we need, use the biggest: the rest are likely specks.
    chosen = patches[:4]
    middle = np.mean([(patch.x, patch.y) for patch in chosen], axis=0)
    points = []
    for patch in chosen:
        if patch.kind == "corner":
            points.append((patch.x, patch.y))
        else:
            # The play area's corner is the point of the patch furthest from the middle.
            distances = np.linalg.norm(patch.outline - middle, axis=1)
            points.append(tuple(patch.outline[np.argmax(distances)]))
    quad = np.array(points, dtype=np.float32)
    if len(cv2.convexHull(quad)) < 4:
        return None  # one is inside the others, so they can't be four corners
    corners = clockwise_from_top_left(quad.astype(float), width, height)
    return corners if is_big_enough(corners, width, height) else None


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


def missing_corners_message(patches: list[TapePatch]) -> str:
    """Explain why four corners weren't found, in words staff can act on."""
    if len(patches) >= 4:
        return (
            "Found tape-coloured patches that don't make four clear corners. "
            "Is something else of that colour in view?"
        )
    clear = sum(patch.kind == "corner" for patch in patches)
    others = len(patches) - clear
    found = f"Found only {clear} clear {'corner' if clear == 1 else 'corners'}"
    if others:
        found += f" and {others} small or unclear {'patch' if others == 1 else 'patches'} of tape"
    return f"{found}. Is a corner covered or out of view?"
