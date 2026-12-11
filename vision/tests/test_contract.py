"""Contract tests (SPEC.md D-2).

Every example in contract/examples/ is checked here and, separately, by the
TypeScript tests in packages/contract. Both sides must agree.
"""

import json
from pathlib import Path

import pytest

from vision.contract import (
    REPO_ROOT,
    SCHEMA_DIR,
    ContractError,
    default_settings,
    is_valid,
    message_types,
    validate,
)

EXAMPLES_DIR = REPO_ROOT / "contract" / "examples"


def _examples(prefix: str) -> list[Path]:
    return sorted(EXAMPLES_DIR.glob(f"*/{prefix}*.json"))


def _id(path: Path) -> str:
    return f"{path.parent.name}/{path.stem}"


@pytest.mark.parametrize("path", _examples("valid"), ids=_id)
def test_valid_examples_pass(path: Path) -> None:
    message = json.loads(path.read_text(encoding="utf-8"))
    validate(message)


@pytest.mark.parametrize("path", _examples("invalid"), ids=_id)
def test_invalid_examples_fail(path: Path) -> None:
    message = json.loads(path.read_text(encoding="utf-8"))
    with pytest.raises(ContractError):
        validate(message)


def test_every_message_type_has_valid_and_invalid_examples() -> None:
    for message_type in message_types():
        folder = EXAMPLES_DIR / message_type
        assert list(folder.glob("valid*.json")), f"No valid example for {message_type}"
        assert list(folder.glob("invalid*.json")), f"No invalid example for {message_type}"


def test_every_example_folder_matches_a_message_type() -> None:
    folders = {p.name for p in EXAMPLES_DIR.iterdir() if p.is_dir()}
    assert folders == set(message_types())


def test_examples_live_in_the_folder_for_their_type() -> None:
    for path in _examples("valid"):
        message = json.loads(path.read_text(encoding="utf-8"))
        assert message["type"] == path.parent.name, path


def test_schema_type_const_matches_file_name() -> None:
    for message_type in message_types():
        schema = json.loads((SCHEMA_DIR / f"{message_type}.schema.json").read_text("utf-8"))
        assert schema["properties"]["type"]["const"] == message_type


@pytest.mark.parametrize(
    "message",
    [None, "detections", [], {}, {"v": 0}, {"v": 0, "type": "not_a_real_type"}],
    ids=["none", "string", "list", "empty", "no-type", "unknown-type"],
)
def test_malformed_messages_are_rejected_not_crashed_on(message: object) -> None:
    assert is_valid(message) is False


def test_error_message_says_where_the_problem_is() -> None:
    bad = {
        "v": 0,
        "type": "detections",
        "t": 1,
        "detector": "background",
        "frame": [1280, 720],
        "detections": [{"kind": "person", "x": 2, "y": 0.5, "confidence": None}],
    }
    with pytest.raises(ContractError, match="detections/0/x"):
        validate(bad)


def test_default_settings_are_complete_and_valid() -> None:
    validate({"v": 0, "type": "settings", "settings": default_settings()})
