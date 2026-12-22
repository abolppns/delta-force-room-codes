"""Delta Watch — feed validator (core; issue #16).

Canonical implementation lives in scripts/core so production code never
depends on tests/. tests/validate.py is a thin CLI wrapper around this.

Validates a feed JSON file against its JSON Schema, using only the Python
standard library. This is a deliberately small subset of JSON Schema, and the
project's schemas stay inside it (see docs/ARCHITECTURE.md):

  supported keywords: type, required, properties, additionalProperties,
  enum, pattern, format (date-time / date / uri), minimum, maximum,
  minLength, maxLength, minItems, maxItems, items, anyOf.

Usage:
  python3 -m scripts.core.jsonschema_check schemas/room-codes.schema.json data/room-codes.json
  python3 -m scripts.core.jsonschema_check --all        # validate every feed in data/ + history

Exit code: 0 when all files are valid, 1 otherwise. Prints one line per error.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$"
)
_URI_RE = re.compile(r"^https?://\S+$")

_TYPE_CHECKS = {
    "object": lambda v: isinstance(v, dict),
    "array": lambda v: isinstance(v, list),
    "string": lambda v: isinstance(v, str),
    "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
    "boolean": lambda v: isinstance(v, bool),
    "null": lambda v: v is None,
}


def _format_ok(fmt, value):
    if fmt == "date":
        return bool(_DATE_RE.match(value))
    if fmt == "date-time":
        return bool(_DATETIME_RE.match(value))
    if fmt == "uri":
        return bool(_URI_RE.match(value))
    return True  # unknown formats are not enforced


def validate(instance, schema, path="$", errors=None):
    """Return a list of error strings (empty = valid)."""
    if errors is None:
        errors = []
    if "anyOf" in schema:
        if any(not validate(instance, sub, path, []) for sub in schema["anyOf"]):
            return errors
        errors.append(f"{path}: does not match anyOf")
        return errors

    types = schema.get("type")
    if types is not None:
        types = [types] if isinstance(types, str) else types
        if not any(_TYPE_CHECKS[t](instance) for t in types):
            errors.append(f"{path}: expected type {types}, got {type(instance).__name__}")
            return errors  # further checks are meaningless on the wrong type

    if "enum" in schema and instance not in schema["enum"]:
        errors.append(f"{path}: {instance!r} not in enum {schema['enum']}")

    if isinstance(instance, str):
        # re.ASCII: Python's \d/\w are Unicode-aware by default, so a
        # pattern like ^\d{4}$ would also accept Persian/Indic digits
        # (issue #1). All schema patterns are meant to be ASCII-only.
        if "pattern" in schema and not re.search(
                schema["pattern"], instance, re.ASCII):
            errors.append(f"{path}: {instance!r} does not match /{schema['pattern']}/")
        if "format" in schema and not _format_ok(schema["format"], instance):
            errors.append(f"{path}: {instance!r} is not a valid {schema['format']}")
        if "minLength" in schema and len(instance) < schema["minLength"]:
            errors.append(f"{path}: shorter than minLength {schema['minLength']}")
        if "maxLength" in schema and len(instance) > schema["maxLength"]:
            errors.append(f"{path}: longer than maxLength {schema['maxLength']}")

    if isinstance(instance, (int, float)) and not isinstance(instance, bool):
        if "minimum" in schema and instance < schema["minimum"]:
            errors.append(f"{path}: {instance} < minimum {schema['minimum']}")
        if "maximum" in schema and instance > schema["maximum"]:
            errors.append(f"{path}: {instance} > maximum {schema['maximum']}")

    if isinstance(instance, list):
        if "minItems" in schema and len(instance) < schema["minItems"]:
            errors.append(f"{path}: fewer than minItems {schema['minItems']}")
        if "maxItems" in schema and len(instance) > schema["maxItems"]:
            errors.append(f"{path}: more than maxItems {schema['maxItems']}")
        item_schema = schema.get("items")
        if item_schema:
            for i, item in enumerate(instance):
                validate(item, item_schema, f"{path}[{i}]", errors)

    if isinstance(instance, dict):
        for key in schema.get("required", []):
            if key not in instance:
                errors.append(f"{path}: missing required field {key!r}")
        props = schema.get("properties", {})
        for key, value in instance.items():
            if key in props:
                validate(value, props[key], f"{path}.{key}", errors)
            elif schema.get("additionalProperties") is False:
                errors.append(f"{path}: unexpected field {key!r}")
    return errors


SCHEMA_FOR = {
    "room-codes.json": "room-codes.schema.json",
    "weapons-feed.json": "weapons-feed.schema.json",
    "news-feed.json": "news-feed.schema.json",
    "keycards.json": "keycards.schema.json",
    "operators.json": "operators.schema.json",
    "weapon-stats.json": "weapon-stats.schema.json",
    "ammo-chart.json": "ammo-chart.schema.json",
    "fishing.json": "fishing.schema.json",
    "blacksite.json": "blacksite.schema.json",
    "collectibles.json": "collectibles.schema.json",
    "crafting.json": "crafting.schema.json",
    "gear.json": "gear.schema.json",
    "consumables.json": "consumables.schema.json",
    "search-index.json": "search-index.schema.json",
    # v48 (audit sec#10): these were never checked by --all.
    "telegram-news.json": "telegram-news.schema.json",
    "missions.json": "missions.schema.json",
}


def check_file(schema_path, data_path):
    schema = json.loads(Path(schema_path).read_text(encoding="utf-8"))
    data = json.loads(Path(data_path).read_text(encoding="utf-8"))
    return validate(data, schema)


def main(argv):
    pairs = []
    if "--all" in argv:
        for data_name, schema_name in SCHEMA_FOR.items():
            pairs.append((ROOT / "schemas" / schema_name, ROOT / "data" / data_name))
        # The Telegram review archive (not deployed) uses the same schema.
        pairs.append((ROOT / "schemas" / "telegram-news.schema.json",
                      ROOT / "drafts" / "telegram-news.json"))
        # Phase 9: one data file per Operations map, all against the
        # same schema (data/maps/<slug>.json, built by
        # scripts/build_map_data.py).
        for map_file in sorted((ROOT / "data" / "maps").glob("*.json")):
            pairs.append((ROOT / "schemas" / "map-data.schema.json", map_file))
        for hist in sorted((ROOT / "data" / "history").glob("*.json")):            # data/history/index.json is a different document (a month list),
            # validated against its own schema — not history.schema.json.
            # (Bug 25: --all used to fail on index.json for this reason.)
            if hist.name == "index.json":
                pairs.append((ROOT / "schemas" / "history-index.schema.json", hist))
            else:
                pairs.append((ROOT / "schemas" / "history.schema.json", hist))
    elif len(argv) == 3:
        pairs.append((Path(argv[1]), Path(argv[2])))
    else:
        print(__doc__)
        return 2

    failed = 0
    for schema_path, data_path in pairs:
        if not data_path.exists():
            print(f"SKIP {data_path}: file not found")
            continue
        errors = check_file(schema_path, data_path)
        if errors:
            failed += 1
            print(f"FAIL {data_path} (against {schema_path.name}):")
            for err in errors:
                print(f"  - {err}")
        else:
            print(f"OK   {data_path}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
