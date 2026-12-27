#!/usr/bin/env python3
"""Build data/maps/<slug>.json for all 6 Delta Force Operations maps.

Source: https://cdn.th.gl/delta-force/version.json + the node .raw files it
points at — the same public CDN the single-file Zero Dam viewer used
(see ~/workspace/your_files/delta-force-zero-dam/build_viewer.py).
No cheats, no game-file access, only that public CDN.

Each output file is the complete input for web/assets/js/map-engine.js:
tile template, icon sprite (+ its pixel size), bounds, transformation,
zoom limits, floors, groups, icon rects, valuable types, floor-plan
overlays and markers in [type, lat, lng, group, floor] form.

Marker counts are verified against version.json counts.byMap — if a
count differs from the expected totals, the script fails loudly and
prints both numbers instead of writing a stale file.

Usage:
  python3 scripts/build_map_data.py            # fetch live, write files
  python3 scripts/build_map_data.py --dry-run  # fetch + verify, write nothing

Run from the repo root.
"""

import json
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CDN = "https://cdn.th.gl/delta-force"
UA = {"User-Agent": "Mozilla/5.0 (Delta Watch map data build)"}

# slug -> th.gl node name + floor nodes (floor id -> node name).
# Zero Dam has 4 indoor floors (f4 is a plan with no markers);
# Space City has 2 (f1 is a plan with no markers); the other maps
# are ground-only. Node names come from build_viewer.py.
MAPS = {
    "zero-dam": {
        "name": "Zero Dam",
        "node": "Dam_Iris",
        "floors": {"f1": "Dam_Iris_floor_1", "f2": "Dam_Iris_floor_2",
                   "f3": "Dam_Iris_floor_3", "f4": "Dam_Iris_floor_4"},
    },
    "layali-grove": {"name": "Layali Grove", "node": "Forrest", "floors": {}},
    "space-city": {
        "name": "Space City",
        "node": "SpaceCenter",
        "floors": {"f1": "SpaceCenter_floor_1", "f2": "SpaceCenter_floor_2"},
    },
    "tide-prison": {"name": "Tide Prison", "node": "Tide", "floors": {}},
    "brakkesh": {"name": "Brakkesh", "node": "Brakkesh", "floors": {}},
    "az3": {"name": "AZ3", "node": "AZ-5", "floors": {}},
}

# Marker types the engine highlights with the valuable-only filter
# (same set the Zero Dam map used).
# Safes, hidden stashes and premium/large containers are valuable
# loot by name; without them valuable-only hid every loot marker
# and the loot filter chips all read "(0)" (2026-12-27).
VALUABLE = ["boss", "code_room", "decoding_station",
            "high_value", "keycard_room", "mandel_brick",
            "c_safe", "c_small_safe", "c_hidden_stash",
            "c_premium_suitcase", "c_premium_storage_box",
            "c_large_weapon_crate"]

# Expected totals from version.json at build time (Dec 2026) — the
# script trusts version.json over these; they are only printed for
# the human-readable summary.
EXPECTED = {
    "zero-dam": {"ground": 457, "f1": 23, "f2": 49, "f3": 52, "f4": 0},
    "layali-grove": {"ground": 96},
    "space-city": {"ground": 410, "f1": 0, "f2": 6},
    "tide-prison": {"ground": 93},
    "brakkesh": {"ground": 71},
    "az3": {"ground": 70},
}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req) as resp:
        return resp.read()


def webp_size(data):
    """Pixel dimensions of a WebP file (VP8X / VP8L / VP8), stdlib only."""
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise ValueError("not a WebP file")
    chunk = data[12:16]
    if chunk == b"VP8X":
        w = int.from_bytes(data[24:27], "little") + 1
        h = int.from_bytes(data[27:30], "little") + 1
        return [w, h]
    if chunk == b"VP8L":
        b = data[21:25]
        w = (b[0] | ((b[1] & 0x3F) << 8)) + 1
        h = ((b[1] >> 6) | (b[2] << 2) | ((b[3] & 0x0F) << 10)) + 1
        return [w, h]
    if chunk == b"VP8 ":
        # Lossy frame header: 14-bit width/height at bit offset 14.
        bits = int.from_bytes(data[20:24], "little")
        w = (bits >> 14) & 0x3FFF
        h = (bits >> 28) & 0x3FFF | ((data[24] & 0x3F) << 4)
        return [w, h]
    raise ValueError(f"unsupported WebP chunk {chunk!r}")


def base_type(t, icons):
    """Map a raw node type to the canonical icon type (build_viewer.py)."""
    if t in icons:
        return t
    if t == "vextract":
        return "extract"
    for suffix, canonical in (("zipline", "zipline"), ("recon", "recon"),
                              ("boss", "boss"), ("server", "c_server"),
                              ("drawer", "c_drawer"), ("locker", "c_locker"),
                              ("safe", "c_safe"), ("high_value", "high_value")):
        if t.endswith(suffix):
            return canonical
    return None


def main(argv):
    dry_run = "--dry-run" in argv
    version = json.loads(get(CDN + "/version.json"))
    time.sleep(0.2)
    tiles = version["data"]["tiles"]
    nodes = version["more"]["nodes"]
    counts_by_map = version.get("counts", {}).get("byMap", {})

    icons = {}
    groups = []
    for g in version["data"]["filters"]:
        groups.append(g["group"])
        for val in g["values"]:
            icons[val["id"]] = [val["icon"]["x"], val["icon"]["y"],
                                val["icon"]["width"], val["icon"]["height"]]
    group_of = {}
    for g in version["data"]["filters"]:
        for val in g["values"]:
            group_of[val["id"]] = g["group"]

    sprite_url = CDN + version["more"]["icons"]
    sprite_size = webp_size(get(sprite_url))
    time.sleep(0.2)
    for rect in icons.values():
        if rect[0] + rect[2] > sprite_size[0] or rect[1] + rect[3] > sprite_size[1]:
            raise SystemExit(f"icon rect {rect} outside sprite {sprite_size}")

    pat = re.compile(r"([a-z][a-z0-9_]*)@(-?\d+):(\d+)")

    def markers_of(node_name):
        data = get(CDN + nodes[node_name])
        time.sleep(0.2)
        text = data.decode("utf-8", errors="ignore")
        return {(t, int(lat), int(lng)) for t, lat, lng in pat.findall(text)}

    out_dir = ROOT / "data" / "maps"
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    summary = {}
    for slug, spec in MAPS.items():
        tile = tiles[spec["node"]]
        floors = ["ground"] + list(spec["floors"])
        raw = {}
        for floor in floors:
            node = spec["node"] if floor == "ground" else spec["floors"][floor]
            raw[floor] = markers_of(node)
        # Verify against version.json counts (missing entry means 0).
        for floor in floors:
            node = spec["node"] if floor == "ground" else spec["floors"][floor]
            expected = counts_by_map.get(node, 0)
            got = len(raw[floor])
            if got != expected:
                raise SystemExit(
                    f"{slug} {floor} ({node}): got {got} markers, "
                    f"version.json says {expected} — refusing to write")
        markers = []
        used_types = set()
        for floor in floors:
            for raw_type, lat, lng in sorted(raw[floor]):
                canonical = base_type(raw_type, icons)
                if canonical is None:
                    raise SystemExit(f"{slug}: unmapped raw type {raw_type!r}")
                used_types.add(canonical)
                markers.append([canonical, lat, lng, group_of[canonical], floor])
        overlays = {}
        for floor, node in spec["floors"].items():
            ovs = [{"url": CDN + ov["url"], "bounds": ov["bounds"],
                    "label": ov["label"]}
                   for ov in tiles[node].get("overlays", [])]
            if ovs:
                overlays[floor] = ovs
        doc = {
            "schema_version": 1,
            "slug": slug,
            "name": spec["name"],
            "node": spec["node"],
            "generated_at": now,
            "source": {
                "id": "th-gl",
                "url": CDN + "/version.json",
                "version_id": version.get("id"),
                "version_created_at": version.get("createdAt"),
                "note": ("Markers, tile config and icon rects from the th.gl "
                         "public CDN (same source the Zero Dam viewer used). "
                         "Tile/sprite/overlay URLs are a documented hotlink: "
                         "the tile set is far too large to vendor."),
            },
            "tile_template": CDN + tile["url"],
            "sprite": sprite_url,
            "sprite_size": sprite_size,
            "bounds": tile["options"]["bounds"],
            "transformation": tile["transformation"],
            "min_zoom": tile.get("minZoom", -5),
            "max_zoom": tile.get("maxZoom", 12),
            "tile_size": tile["options"].get("tileSize", 512),
            "min_native_zoom": tile["options"].get("minNativeZoom", 0),
            "max_native_zoom": tile["options"].get("maxNativeZoom", 4),
            "floors": floors,
            "groups": groups,
            "icons": {t: icons[t] for t in sorted(used_types)},
            "valuable": VALUABLE,
            "overlays": overlays,
            "markers": markers,
        }
        counts = {f: len(raw[f]) for f in floors}
        summary[slug] = counts
        print(f"{slug}: {sum(counts.values())} markers {counts} "
              f"(expected {EXPECTED[slug]})")
        if not dry_run:
            out_dir.mkdir(parents=True, exist_ok=True)
            path = out_dir / f"{slug}.json"
            path.write_text(json.dumps(doc, indent=1, sort_keys=True) + "\n",
                            encoding="utf-8")
            print(f"  wrote {path}")
    total = sum(sum(c.values()) for c in summary.values())
    print(f"total: {total} markers across {len(summary)} maps")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
