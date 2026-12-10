"""Delta Force Tracker — schema validation wrapper (Phase 3).

The canonical validator lives in tests/validate.py (Phase 2, stdlib-only
JSON Schema subset). The runner imports it from there so there is exactly
one implementation of validation, used by the runner, the tests, and CI.
"""

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent


def _load_validator():
    path = ROOT / "tests" / "validate.py"
    spec = importlib.util.spec_from_file_location("dft_validate", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_VALIDATOR = None


def _validator():
    global _VALIDATOR
    if _VALIDATOR is None:
        _VALIDATOR = _load_validator()
    return _VALIDATOR


class ValidationError(Exception):
    """A feed failed schema validation (or a sanity check)."""


def validate_data(data, schema_path):
    """Validate a parsed feed dict against a schema file.

    Returns a list of error strings (empty = valid).
    """
    schema = json.loads(Path(schema_path).read_text(encoding="utf-8"))
    return _validator().validate(data, schema)


def validate_file(schema_path, data_path):
    """Validate a feed JSON file against a schema file. Returns errors."""
    return _validator().check_file(schema_path, data_path)


def check_or_raise(data, schema_path):
    """Validate data; raise ValidationError with all errors if invalid."""
    errors = validate_data(data, schema_path)
    if errors:
        raise ValidationError(
            f"{schema_path}: " + "; ".join(errors))
