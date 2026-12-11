"""Detector tests on synthetic frames with known expected output (SPEC.md D-2)."""

import pytest

from vision.contract import default_settings, is_valid
from vision.detectors import (
    DEFAULT_DETECTOR,
    DETECTOR_CLASSES,
    Detector,
    create_detectors,
    detector_names,
)
from vision.detectors.dark_blobs import DarkBlobsDetector
from vision.synthetic import floor_frame

# How far a reported centre may be from where the person was drawn,
# in normalized image coordinates.
TOLERANCE = 0.01

PEOPLE = [(0.2, 0.3), (0.5, 0.5), (0.8, 0.7)]
CORNERS = [(0.05, 0.05), (0.95, 0.05), (0.95, 0.95), (0.05, 0.95)]


def positions(detections: list[dict]) -> list[tuple[float, float]]:
    """Detections as sorted (x, y) pairs, for comparing with what was drawn."""
    return sorted((d["x"], d["y"]) for d in detections)


def assert_found_people_at(detections: list[dict], expected: list[tuple[float, float]]) -> None:
    found = positions(detections)
    assert len(found) == len(expected), found
    for (x, y), (ex, ey) in zip(found, sorted(expected), strict=True):
        assert x == pytest.approx(ex, abs=TOLERANCE)
        assert y == pytest.approx(ey, abs=TOLERANCE)


@pytest.fixture
def detector() -> DarkBlobsDetector:
    return DarkBlobsDetector(default_settings())


def test_empty_floor_has_no_detections(detector: DarkBlobsDetector) -> None:
    assert detector.detect(floor_frame()) == []


def test_finds_people_where_they_were_drawn(detector: DarkBlobsDetector) -> None:
    assert_found_people_at(detector.detect(floor_frame(people=PEOPLE)), PEOPLE)


def test_ignores_tape_corners(detector: DarkBlobsDetector) -> None:
    frame = floor_frame(people=PEOPLE, tape_corners=CORNERS)
    assert_found_people_at(detector.detect(frame), PEOPLE)


@pytest.mark.parametrize("lighting", [0.7, 1.2])
def test_copes_with_a_lighting_change(detector: DarkBlobsDetector, lighting: float) -> None:
    frame = floor_frame(people=PEOPLE, lighting=lighting)
    assert_found_people_at(detector.detect(frame), PEOPLE)


def test_copes_with_noise(detector: DarkBlobsDetector) -> None:
    frame = floor_frame(people=PEOPLE, noise=15)
    assert_found_people_at(detector.detect(frame), PEOPLE)
    assert detector.detect(floor_frame(noise=15)) == []


def test_works_at_any_frame_size(detector: DarkBlobsDetector) -> None:
    frame = floor_frame(people=PEOPLE, size=(1280, 720))
    assert_found_people_at(detector.detect(frame), PEOPLE)


def test_detections_match_the_contract(detector: DarkBlobsDetector) -> None:
    message = {
        "v": 0,
        "type": "detections",
        "t": 1.0,
        "detector": detector.name,
        "frame": [640, 480],
        "detections": detector.detect(floor_frame(people=PEOPLE)),
    }
    assert is_valid(message)


def test_explain_gives_a_mask_the_size_of_the_frame(detector: DarkBlobsDetector) -> None:
    frame = floor_frame(people=PEOPLE)
    mask = detector.explain(frame, detector.detect(frame))
    assert mask.shape == frame.shape[:2]
    # Where a person stands the mask is marked; the empty floor is not.
    assert mask[240, 320] > 0
    assert mask[20, 600] == 0


def test_a_grey_frame_does_not_crash(detector: DarkBlobsDetector) -> None:
    grey = floor_frame(people=PEOPLE)[:, :, 0]
    assert_found_people_at(detector.detect(grey), PEOPLE)


def test_registry_lists_every_detector_once() -> None:
    names = detector_names()
    assert DEFAULT_DETECTOR in names
    assert len(names) == len(set(names))
    assert all(issubclass(cls, Detector) for cls in DETECTOR_CLASSES)


def test_registry_creates_one_of_each_with_the_settings() -> None:
    settings = default_settings()
    detectors = create_detectors(settings)
    assert list(detectors) == detector_names()
    for name, made in detectors.items():
        assert made.name == name
        assert made.settings is settings
