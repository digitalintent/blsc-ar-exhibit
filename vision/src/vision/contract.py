"""Message contract validation (SPEC.md section 6).

The JSON Schemas in the repo's top-level `contract/schemas/` folder are the
source of truth. This module loads them and checks messages against them, so
vision never sends a message the game cannot understand.

Example:
    >>> validate({"v": 0, "type": "reset_mode"})   # passes silently
    >>> is_valid({"v": 0, "type": "reset_mode", "extra": 1})
    True
"""

import json
from functools import cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match
from referencing import Registry, Resource

# vision/src/vision/contract.py -> repo root is three folders up from this package.
REPO_ROOT = Path(__file__).resolve().parents[3]
SCHEMA_DIR = REPO_ROOT / "contract" / "schemas"
DEFAULT_SETTINGS_FILE = REPO_ROOT / "contract" / "defaults" / "settings.json"

# Files in SCHEMA_DIR that hold shared definitions rather than a message type.
_NOT_MESSAGES = {"common"}


class ContractError(ValueError):
    """A message does not match the contract."""


@cache
def _load() -> tuple[dict[str, Draft202012Validator], Registry]:
    """Load every schema once and build one validator per message type."""
    schemas = {
        path.name.removesuffix(".schema.json"): json.loads(path.read_text(encoding="utf-8"))
        for path in sorted(SCHEMA_DIR.glob("*.schema.json"))
    }
    if not schemas:
        raise RuntimeError(f"No contract schemas found in {SCHEMA_DIR}")

    # The registry lets schemas refer to each other by their $id
    # (e.g. "common.schema.json#/$defs/point").
    registry = Registry().with_resources(
        (schema["$id"], Resource.from_contents(schema)) for schema in schemas.values()
    )
    validators = {
        name: Draft202012Validator(schema, registry=registry)
        for name, schema in schemas.items()
        if name not in _NOT_MESSAGES
    }
    return validators, registry


def message_types() -> list[str]:
    """All message types the contract defines, e.g. ["connections", "corners_result", ...]."""
    validators, _ = _load()
    return sorted(validators)


def validate(message: Any) -> None:
    """Raise ContractError if `message` does not match its schema.

    Messages of a type this contract does not know are rejected too. Callers
    that receive messages should log and drop them, never crash (AGENTS.md).
    """
    if not isinstance(message, dict):
        raise ContractError("Message must be a JSON object")
    message_type = message.get("type")
    validators, _ = _load()
    validator = validators.get(message_type) if isinstance(message_type, str) else None
    if validator is None:
        raise ContractError(f"Unknown message type: {message_type!r}")

    # best_match picks the most relevant error when there are several.
    error = best_match(validator.iter_errors(message))
    if error is not None:
        where = "/".join(str(part) for part in error.absolute_path) or "(message)"
        raise ContractError(f"Invalid {message_type} message at {where}: {error.message}")


def is_valid(message: Any) -> bool:
    """True if `message` matches the contract."""
    try:
        validate(message)
    except ContractError:
        return False
    return True


def default_settings() -> dict[str, Any]:
    """The exhibit settings to use until the server sends its own (a fresh copy each call)."""
    return json.loads(DEFAULT_SETTINGS_FILE.read_text(encoding="utf-8"))
