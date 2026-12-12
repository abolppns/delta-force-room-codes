"""Delta Force Tracker — schema validation wrapper (Phase 3).

The canonical validator lives in scripts/core/jsonschema_check.py
(stdlib-only JSON Schema subset, issue #16) so production code never
depends on tests/. tests/validate.py wraps the same implementation.
"""

import json
from pathlib import Path

from . import jsonschema_check as _validator_module


def _validator():
    return _validator_module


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
