"""Background subtraction tests on synthetic frames (SPEC.md V-4, V-5, D-2)."""

import cv2
import numpy as np
import pytest

from vision.contract import default_settings, is_valid
from vision.detectors import background
from vision.detectors.background import LEARN_FRAMES, STILL_FOR_SECONDS, BackgroundDetector
from vision.synthetic import floor_frame

# How far a reported centre may be from where the person was drawn,
# in normalized image coordinates.
TOLERANCE = 0.01

# A little camera noise on every frame, different each frame, as a real camera has.
NOISE = 4


def empty_floor(seed: int = 0, **options) -> np.ndarray:
    return floor_frame(noise=NOISE, seed=seed, **options)


def learned_detector(settings: dict | None = None, **options) -> BackgroundDetector:
    """A detector that has learned the empty floor from noisy frames."""
    detector = BackgroundDetector(settings or default_settings())
    for seed in range(LEARN_FRAMES):
        assert detector.detect(empty_floor(seed, **options)) == []
    assert detector.status_note() is None
    return detector


def assert_found_people_at(detections: list[dict], expected: list[tuple[float, float]]) -> None:
    """Exactly one detection near each expected person."""
    found = [(d["x"], d["y"]) for d in detections]
    assert len(found) == len(expected), found
    for ex, ey in expected:
        nearest = min(found, key=lambda point: (point[0] - ex) ** 2 + (point[1] - ey) ** 2)
        assert nearest[0] == pytest.approx(ex, abs=TOLERANCE), (nearest, (ex, ey))
        assert nearest[1] == pytest.approx(ey, abs=TOLERANCE), (nearest, (ex, ey))
        found.remove(nearest)


def with_people(people, seed: int = 100, **options) -> np.ndarray:
    return floor_frame(people=people, noise=NOISE, seed=seed, **options)


# --- Learning ---


def test_reports_nothing_and_says_so_while_learning() -> None:
    detector = BackgroundDetector(default_settings())
    assert detector.status_note() is not None
    assert "learning" in detector.status_note()
    # Even with someone in view: we can't tell them from the floor yet.
    assert detector.detect(with_people([(0.5, 0.5)])) == []


def test_empty_floor_has_no_detections() -> None:
    detector = learned_detector()
    for seed in range(100, 130):
        assert detector.detect(empty_floor(seed)) == []


# --- Finding people ---


@pytest.mark.parametrize(
    "people",
    [
        [(0.5, 0.5)],
        [(0.2, 0.3), (0.5, 0.5), (0.8, 0.7)],
        # Ten people in two rows.
        [(0.1 + 0.2 * column, row) for row in (0.3, 0.7) for column in range(5)],
    ],
    ids=["one", "three", "ten"],
)
def test_finds_people_where_they_were_drawn(people) -> None:
    detector = learned_detector()
    assert_found_people_at(detector.detect(with_people(people)), people)


def test_tells_apart_people_standing_close_together() -> None:
    # Centres 0.1 of the width apart, so only a small gap between them.
    people = [(0.45, 0.5), (0.55, 0.5)]
    assert_found_people_at(learned_detector().detect(with_people(people)), people)


def test_finds_people_at_the_edges() -> None:
    # Each person's edge touches the side of the image.
    people = [(0.04, 0.5), (0.96, 0.5), (0.5, 0.06), (0.5, 0.94)]
    assert_found_people_at(learned_detector().detect(with_people(people)), people)


def test_counts_a_person_half_out_of_view() -> None:
    found = learned_detector().detect(with_people([(0.0, 0.5)]))
    assert len(found) == 1
    assert found[0]["x"] < 0.05


def test_finds_people_on_a_widescreen_frame() -> None:
    people = [(0.3, 0.3), (0.7, 0.6)]
    detector = learned_detector(size=(1280, 720))
    assert_found_people_at(detector.detect(with_people(people, size=(1280, 720))), people)


def test_detections_match_the_contract() -> None:
    message = {
        "v": 0,
        "type": "detections",
        "t": 1.0,
        "detector": "background",
        "frame": [640, 480],
        "detections": learned_detector().detect(with_people([(0.3, 0.3)])),
    }
    assert is_valid(message)


def test_a_person_standing_still_is_not_absorbed(monkeypatch) -> None:
    detector = learned_detector()
    # Follow slow changes 50 times faster than usual, so the test is quick.
    # At this rate 150 frames would absorb anything the detector let through.
    monkeypatch.setattr(background, "ADAPT_RATE", 0.05)
    for seed in range(150):
        found = detector.detect(with_people([(0.5, 0.5)], seed=seed))
    assert_found_people_at(found, [(0.5, 0.5)])


def test_the_background_follows_slow_change_where_nobody_is(monkeypatch) -> None:
    detector = learned_detector()
    monkeypatch.setattr(background, "ADAPT_RATE", 0.05)
    # A patch of floor that slowly got darker (a moved lamp, say), next to a person.
    for seed in range(150):
        frame = with_people([(0.3, 0.5)], seed=seed)
        darkness = min(1.0, seed / 100)
        cv2.rectangle(frame, (400, 100), (600, 400), (200 - 40 * darkness,) * 3, thickness=-1)
        found = detector.detect(frame)
    # The patch has become floor; the person has not.
    assert_found_people_at(found, [(0.3, 0.5)])


# --- Lighting and noise ---


def test_noise_gives_no_false_people() -> None:
    detector = learned_detector()
    for seed in range(200, 230):
        assert detector.detect(floor_frame(noise=12, seed=seed)) == []


def test_slow_lighting_drift_gives_no_false_people() -> None:
    """The room slowly gets 15% brighter, then 15% darker than at the start."""
    detector = learned_detector()
    levels = np.concatenate([np.linspace(1.0, 1.15, 40), np.linspace(1.15, 0.85, 80)])
    for seed, lighting in enumerate(levels):
        assert detector.detect(empty_floor(seed, lighting=lighting)) == []
    # People are still found in the new light.
    assert_found_people_at(detector.detect(with_people([(0.5, 0.5)], lighting=0.85)), [(0.5, 0.5)])


def test_lighting_flicker_gives_no_false_people() -> None:
    detector = learned_detector()
    for seed in range(20):
        lighting = 0.9 if seed % 2 else 1.1
        assert detector.detect(empty_floor(seed, lighting=lighting)) == []
        found = detector.detect(with_people([(0.3, 0.6)], seed=seed + 1000, lighting=lighting))
        assert_found_people_at(found, [(0.3, 0.6)])


def test_uneven_slow_drift_is_followed() -> None:
    """One side of the room slowly gets brighter, as with daylight from a window."""
    detector = learned_detector()
    brighter_to_the_right = np.linspace(1.0, 1.12, 640, dtype=np.float32)[np.newaxis, :, np.newaxis]
    for seed, amount in enumerate(np.linspace(0, 1, 60)):
        frame = empty_floor(seed).astype(np.float32) * (1 + (brighter_to_the_right - 1) * amount)
        assert detector.detect(np.clip(frame, 0, 255).astype(np.uint8)) == []


# --- Re-learning (V-5) ---


def bag_on_the_floor(frame: np.ndarray) -> np.ndarray:
    """Draw a dark bag someone left behind, near the bottom right."""
    height, width = frame.shape[:2]
    top_left = (width * 500 // 640, height * 380 // 480)
    bottom_right = (width * 560 // 640, height * 430 // 480)
    cv2.rectangle(frame, top_left, bottom_right, (40, 40, 90), thickness=-1)
    return frame


def test_relearn_forgets_an_object_left_on_the_floor() -> None:
    detector = learned_detector()
    assert len(detector.detect(bag_on_the_floor(empty_floor(500)))) == 1

    assert detector.relearn() is True
    assert "learning" in detector.status_note()
    for seed in range(LEARN_FRAMES):
        assert detector.detect(bag_on_the_floor(empty_floor(600 + seed))) == []

    # The bag is now part of the floor, and people are still found.
    assert detector.detect(bag_on_the_floor(empty_floor(700))) == []
    frame = bag_on_the_floor(with_people([(0.3, 0.3)], seed=701))
    assert_found_people_at(detector.detect(frame), [(0.3, 0.3)])


# --- Healing ---


class FakeClock:
    """Time that only moves when a test says so."""

    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


# Frames are fed in once a second of fake time: slow enough to keep the tests
# quick, often enough for the once-a-second stillness snapshots. They are
# small too, since the detector shrinks them to 320 pixels wide anyway.
STEP = 1.0
SMALL = {"size": (320, 240)}


def empty_floor_small(seed: int) -> np.ndarray:
    return empty_floor(seed, **SMALL)


def small_with_people(people, seed: int) -> np.ndarray:
    return with_people(people, seed=seed, **SMALL)


def run_for(detector: BackgroundDetector, clock: FakeClock, seconds: float, frame_at) -> list:
    """Feed frames for `seconds` of fake time. `frame_at(i)` gives frame i."""
    found: list = []
    for i in range(round(seconds / STEP)):
        clock.now += STEP
        found = detector.detect(frame_at(i))
    return found


def test_a_ghost_from_learning_with_someone_on_the_floor_heals() -> None:
    # Vision restarted while someone stood at (0.5, 0.5), so they were learned
    # as part of the floor. Then they walked off.
    clock = FakeClock()
    detector = BackgroundDetector(default_settings(), clock=clock)
    for seed in range(LEARN_FRAMES):
        detector.detect(small_with_people([(0.5, 0.5)], seed=seed))
    assert_found_people_at(detector.detect(empty_floor_small(100)), [(0.5, 0.5)])  # the ghost

    # Still there just before the time is up...
    found = run_for(detector, clock, STILL_FOR_SECONDS - 5, lambda i: empty_floor_small(200 + i))
    assert_found_people_at(found, [(0.5, 0.5)])
    # ...and gone just after.
    found = run_for(detector, clock, 10, lambda i: empty_floor_small(400 + i))
    assert found == []

    # Someone stepping onto the healed spot is found again.
    assert_found_people_at(detector.detect(small_with_people([(0.5, 0.5)], seed=500)), [(0.5, 0.5)])


def test_an_object_left_on_the_floor_heals_without_relearning() -> None:
    clock = FakeClock()
    detector = BackgroundDetector(default_settings(), clock=clock)
    for seed in range(LEARN_FRAMES):
        detector.detect(empty_floor_small(seed))
    found = run_for(
        detector,
        clock,
        STILL_FOR_SECONDS + 5,
        lambda i: bag_on_the_floor(empty_floor_small(100 + i)),
    )
    assert found == []
    # People are still found, next to the bag.
    frame = bag_on_the_floor(small_with_people([(0.3, 0.3)], seed=900))
    assert_found_people_at(detector.detect(frame), [(0.3, 0.3)])


def test_a_person_who_fidgets_is_never_absorbed() -> None:
    clock = FakeClock()
    detector = BackgroundDetector(default_settings(), clock=clock)
    for seed in range(LEARN_FRAMES):
        detector.detect(empty_floor_small(seed))

    # Standing in one place for three minutes, swaying about 1% of the image
    # (a few centimetres) every second or so.
    def swaying(i: int) -> np.ndarray:
        offset = 0.01 * (i % 3 - 1)
        return small_with_people([(0.5 + offset, 0.5)], seed=100 + i)

    found = run_for(detector, clock, 3 * STILL_FOR_SECONDS, swaying)
    assert_found_people_at(found, [(0.5, 0.5)])
    # They were never part of the floor, so walking off leaves no ghost.
    assert detector.detect(empty_floor_small(999)) == []


def test_a_person_who_turns_on_the_spot_is_never_absorbed() -> None:
    # Their outline stays exactly the same; only what's inside it changes
    # (turning round shows hair, then a shirt). The once-a-second snapshot
    # comparison is what keeps them.
    clock = FakeClock()
    detector = BackgroundDetector(default_settings(), clock=clock)
    for seed in range(LEARN_FRAMES):
        detector.detect(empty_floor_small(seed))

    def turning(i: int) -> np.ndarray:
        frame = small_with_people([(0.5, 0.5)], seed=100 + i)
        colour = (60, 50, 40) if i % 2 else (40, 40, 200)  # dark hair, red shirt
        cv2.circle(frame, (160, 120), 8, colour, thickness=-1)
        return frame

    found = run_for(detector, clock, 3 * STILL_FOR_SECONDS, turning)
    assert_found_people_at(found, [(0.5, 0.5)])
    # They were never part of the floor, so walking off leaves no ghost.
    assert detector.detect(empty_floor_small(999)) == []


def test_someone_perfectly_still_for_a_minute_joins_the_floor() -> None:
    # The cost of healing, accepted on purpose: real people are never this
    # still for this long, and when they move they are found again.
    clock = FakeClock()
    detector = BackgroundDetector(default_settings(), clock=clock)
    for seed in range(LEARN_FRAMES):
        detector.detect(empty_floor_small(seed))
    still = run_for(
        detector,
        clock,
        STILL_FOR_SECONDS + 5,
        lambda i: small_with_people([(0.5, 0.5)], seed=100 + i),
    )
    assert still == []
    moved = detector.detect(small_with_people([(0.2, 0.2)], seed=999))
    # They are found where they went. Where they stood now shows bare floor
    # that doesn't match, so a ghost shows there until it heals in turn.
    assert any(abs(d["x"] - 0.2) < TOLERANCE and abs(d["y"] - 0.2) < TOLERANCE for d in moved)


def test_relearning_starts_stillness_afresh() -> None:
    clock = FakeClock()
    detector = BackgroundDetector(default_settings(), clock=clock)
    for seed in range(LEARN_FRAMES):
        detector.detect(empty_floor_small(seed))
    run_for(
        detector,
        clock,
        STILL_FOR_SECONDS - 10,
        lambda i: bag_on_the_floor(empty_floor_small(100 + i)),
    )
    detector.relearn()
    for seed in range(LEARN_FRAMES):
        detector.detect(empty_floor_small(300 + seed))
    # The bag arrives again after re-learning: it gets the whole minute again.
    found = run_for(detector, clock, 20, lambda i: bag_on_the_floor(empty_floor_small(400 + i)))
    assert len(found) == 1


# --- Settings ---


def faint_patch(frame: np.ndarray) -> np.ndarray:
    """A patch 20 grey levels darker than the floor: a pale shirt, say."""
    cv2.circle(frame, (320, 240), 30, (180, 180, 180), thickness=-1)
    return frame


def test_threshold_setting_takes_effect() -> None:
    detector = learned_detector()
    assert detector.detect(faint_patch(empty_floor(800))) == []  # default threshold 30

    detector.apply_settings(
        {**default_settings(), "background": {"threshold": 10, "min_area": 0.002}}
    )
    assert len(detector.detect(faint_patch(empty_floor(801)))) == 1


def test_min_area_setting_takes_effect() -> None:
    detector = learned_detector()
    assert len(detector.detect(with_people([(0.5, 0.5)]))) == 1

    # A person covers about 0.7% of the image, so 1% is too big to count.
    detector.apply_settings(
        {**default_settings(), "background": {"threshold": 30, "min_area": 0.01}}
    )
    assert detector.detect(with_people([(0.5, 0.5)])) == []


# --- Bad input ---


def test_a_frame_size_change_starts_learning_again() -> None:
    detector = learned_detector()  # learned on 4:3 frames
    assert detector.detect(with_people([(0.5, 0.5)], size=(640, 360))) == []
    assert "learning" in detector.status_note()


def test_a_grey_frame_does_not_crash() -> None:
    detector = learned_detector()
    grey = cv2.cvtColor(with_people([(0.5, 0.5)]), cv2.COLOR_BGR2GRAY)
    assert_found_people_at(detector.detect(grey), [(0.5, 0.5)])


def test_explain_shows_what_changed() -> None:
    detector = BackgroundDetector(default_settings())
    frame = with_people([(0.5, 0.5)])
    # While learning, nothing is marked.
    assert not detector.explain(frame, []).any()

    detector = learned_detector()
    mask = detector.explain(frame, detector.detect(frame))
    height, width = mask.shape
    assert width / height == pytest.approx(640 / 480)
    assert mask[height // 2, width // 2] > 0
    assert mask[5, 5] == 0
