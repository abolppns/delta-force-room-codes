#!/usr/bin/env python3
"""Delta Force Tracker — search index generator (Fixes 7).

Reads the static reference data files and builds data/search-index.json:
one entry per searchable item — name (en + fa), type, target page URL.
No descriptions, so the index stays small enough to precache.

Map markers are NOT included: a marker carries no human-readable
name, only an icon id (e.g. "c_ammo_crate"), so markers cannot be
searched by name. Rooms are found through their keycard instead.

Stdlib only. Output is deterministic (entries sorted by type, then
English name; compact JSON — one line, no wasted whitespace, so the
index stays small enough to precache) and written atomically, only
when the content actually changed — `generated_at` is the newest
`generated_at` of the source files, not the run time, so a re-run
with unchanged sources writes nothing. Exits non-zero if a source file is missing or
fails schema validation — the caller must not publish a broken index.

Usage:
  python3 scripts/generate_search_index.py [--data-dir data]
                                           [--out data/search-index.json]
"""

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scripts.core.validate import check_or_raise  # noqa: E402
from scripts.core.write import atomic_write  # noqa: E402

SCHEMA_DIR = Path(__file__).resolve().parent.parent / "schemas"

# Keycards live on their map's hub page (ops-<slug>.html); a card
# with no map (map=null) points at the Operations index instead.
KEYCARD_MAP_PAGES = {
    "zero-dam": "ops-zero-dam.html",
    "layali-grove": "ops-layali-grove.html",
    "space-city": "ops-space-city.html",
    "tide-prison": "ops-tide-prison.html",
    "brakkesh": "ops-brakkesh.html",
    "az3": "ops-az3.html",
}


def _keycard_url(item):
    return KEYCARD_MAP_PAGES.get(item.get("map"), "operations.html")


# (type, source file, items key, target page, name field)
SOURCES = [
    ("keycard", "keycards.json", "cards", None),
    ("operator", "operators.json", "operators", "operators.html"),
    ("weapon", "weapon-stats.json", "weapons", "weapons.html"),
    ("ammo", "ammo-chart.json", "rounds", "ammo-chart.html"),
    ("fish", "fishing.json", "fish", "fishing.html"),
    ("blacksite", "blacksite.json", "facilities", "blacksite.html"),
    ("collectible", "collectibles.json", "items", "collectibles.html"),
    ("crafting", "crafting.json", "recipes", "crafting.html"),
    ("gear", "gear.json", "gear", "gear.html"),
    ("consumable", "consumables.json", "consumables", "consumables.html"),
]

SOURCE_SCHEMAS = {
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
}


def _names(item):
    """Return (en, fa) for an item. Plain-string names are English-only."""
    name = item["name"]
    if isinstance(name, str):
        return name, name
    return name["en"], name["fa"]


def _aliases(item, item_type):
    """Extra search keys for an item. Operators match by real name too."""
    if item_type != "operator":
        return []
    out = []
    for key in ("real_name",):
        real = item.get(key) or {}
        for value in (real.get("en"), real.get("fa")):
            if value and value not in out:
                out.append(value)
    # A real name identical to the codename adds nothing.
    en, fa = _names(item)
    return [a for a in out if a not in (en, fa)]


def build_index(data_dir):
    """Build the index dict from the source files in data_dir."""
    data_dir = Path(data_dir)
    entries = []
    newest = ""
    for item_type, filename, items_key, url in SOURCES:
        path = data_dir / filename
        if not path.exists():
            raise FileNotFoundError(f"missing source file: {path}")
        data = json.loads(path.read_text(encoding="utf-8"))
        check_or_raise(data, str(SCHEMA_DIR / SOURCE_SCHEMAS[filename]))
        generated_at = data.get("generated_at") or ""
        if generated_at > newest:
            newest = generated_at
        for item in data[items_key]:
            en, fa = _names(item)
            if not en or not fa:
                raise ValueError(f"{filename}: item without a name: {item!r}")
            entry = {"n": {"en": en, "fa": fa}, "t": item_type,
                     "u": _keycard_url(item) if item_type == "keycard"
                     else url}
            aliases = _aliases(item, item_type)
            if aliases:
                entry["a"] = aliases
            entries.append(entry)
    # Warfare maps (big-move): name-only entries to each map page.
    # name_fa is null until Spider chooses a Persian spelling, so fa
    # repeats en (same rule as plain-string names). The file is
    # optional for old data dirs; when present it must be valid.
    wf_path = data_dir / "warfare-maps.json"
    if wf_path.exists():
        wf = json.loads(wf_path.read_text(encoding="utf-8"))
        for m in wf.get("maps", []):
            en = m["name_en"]
            fa = m.get("name_fa") or en
            entries.append({"n": {"en": en, "fa": fa}, "t": "warfare",
                            "u": f"warfare-{m['id']}.html"})
    entries.sort(key=lambda e: (e["t"], e["n"]["en"].lower(), e["n"]["fa"]))
    return {
        "schema_version": 1,
        "generated_at": newest,
        "entries": entries,
    }


def compact_json(data):
    """The exact bytes the index is written with (compact, one line)."""
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":"),
                       sort_keys=True) + "\n").encode("utf-8")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default="data")
    parser.add_argument("--out", default="data/search-index.json")
    args = parser.parse_args(argv)

    index = build_index(args.data_dir)
    check_or_raise(index, str(SCHEMA_DIR / "search-index.schema.json"))
    out = Path(args.out)
    new_bytes = compact_json(index)
    # Byte-level no-op: the file is written only when its bytes would
    # change. (content_changed compares parsed content, which would
    # never rewrite a pretty-printed file as compact.)
    try:
        if out.read_bytes() == new_bytes:
            print("no changes")
            return 0
    except OSError:
        pass
    atomic_write(out, new_bytes)
    size_kb = len(new_bytes) / 1024
    print(f"search index: {len(index['entries'])} entries "
          f"({size_kb:.0f} KB) -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
