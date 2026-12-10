"""Delta Force Tracker — one-off v0 -> v1 migration (Phase 2).

Reads the live v0 feed files (room-codes.json, weapons-feed.json,
news-feed.json) and writes their v1 equivalents into data/, plus the first
history file data/history/2026-12.json from the two verified days we have
on record (2026-12-09 and 2026-12-10).

v0 -> v1 changes (see docs/ARCHITECTURE.md, "Migration v0 -> v1"):
  - schema_version: 1 added; generated_at + last_success_at replace updated_at
  - per-feed "sources" provenance array added
  - room codes: per-code "sources" becomes a list of source ids; valid_from is
    the UTC date of the fetch; valid_until is null (reset hour unpublished);
    the wrong rotation note ("19:35 Tehran") is replaced with the honest one
  - builds: "mode" is derived from the code's mode segment (fixes the
    AUG/M16A4 label bug); "source" id added per build
  - news: a stable "id" is derived from the Steam URL (trailing number)
  - history: two known days (Dec 9: 9669 set, verified vs official HQ that
    day; Dec 10: 0713 set, verified vs official HQ + both mirrors)

Usage: python3 scripts/migrate_v0_to_v1.py <v0-dir> [out-dir]
Default v0-dir is the directory this script is run from's repo root.
"""

import json
import re
import sys
from pathlib import Path

CODE_MODE_RE = re.compile(r"^.{1,80}-(Warfare|Operations|Detonation)-[A-Z0-9]{10,30}$")
STEAM_ID_RE = re.compile(r"/(\d+)$")

HONEST_ROTATION_NOTE = (
    "Codes rotate daily; the exact reset time is not officially published "
    "(observed around midnight UTC). Never treat a reset hour as fact."
)

# The two days we can verify from the project record (Phase 1):
# Dec 9 codes were checked live against official HQ on 2026-12-10 00:33 Tehran;
# Dec 10 codes were checked live against official HQ + both mirrors 04:40-04:42 Tehran.
KNOWN_DAYS = {
    "2026-12-09": {
        "Zero Dam": "9669", "Layali Grove": "4095", "Brakkesh": "6775",
        "Space City": "8189", "Tide Prison": "6886", "AZ3": "2193",
    },
    "2026-12-10": {
        "Zero Dam": "0713", "Layali Grove": "0402", "Brakkesh": "0841",
        "Space City": "0239", "Tide Prison": "0535", "AZ3": "0020",
    },
}


def _source_ids(source_string):
    """'deltaforcetools.gg + aimsector.com' -> ['deltaforcetools', 'aimsector']."""
    mapping = {
        "deltaforcetools.gg": "deltaforcetools",
        "aimsector.com": "aimsector",
        "official HQ": "official-hq",
        "senseos.gg": "senseos",
    }
    ids = []
    for part in source_string.split("+"):
        part = part.strip()
        if part in mapping:
            ids.append(mapping[part])
        elif part:
            ids.append(part)
    return ids or ["unknown"]


def migrate_room_codes(v0):
    updated = v0["updated_at"]
    day = updated[:10]
    sources = _source_ids(v0.get("source", ""))
    return {
        "schema_version": 1,
        "generated_at": updated,
        "last_success_at": updated,
        "status": v0.get("status", "verified"),
        "sources": [
            {
                "id": sid,
                "url": "",
                "fetched_at": updated,
                "source_date": day,
                "status": "ok",
            }
            for sid in sources
            if sid != "official-hq"
        ],
        "rotation_note": HONEST_ROTATION_NOTE,
        "codes": [
            {
                "map": c["map"],
                "code": c["code"],
                "valid_from": day,
                "valid_until": None,
                "sources": [s for s in _source_ids(c.get("source", "")) if s != "official-hq"],
                "status": c.get("status", "verified"),
                "fetched_at": c.get("fetched_at", updated),
            }
            for c in v0["codes"]
        ],
    }


def migrate_weapons(v0):
    updated = v0["updated_at"]
    source_id = "senseos"
    builds = []
    for b in v0["top_builds"]:
        match = CODE_MODE_RE.match(b["code"])
        mode = match.group(1).lower() if match else "warfare"
        builds.append(
            {
                "weapon": b["weapon"],
                "slug": b["slug"],
                "mode": mode,
                "tag": b.get("tag", ""),
                "label": b.get("label", ""),
                "code": b["code"],
                "modes": b.get("modes", [mode]),
                "parts": b.get("parts", []),
                "url": b.get("url"),
                "why": b.get("why"),
                "source": source_id,
            }
        )
    return {
        "schema_version": 1,
        "generated_at": updated,
        "last_success_at": updated,
        "status": v0.get("status", "verified"),
        "sources": [
            {"id": source_id, "url": "https://senseos.gg/wiki/delta-force/weapon-builds/",
             "fetched_at": updated, "status": "ok"}
        ],
        "counts": v0["counts"],
        "weapons": v0["weapons"],
        "top_builds": builds,
        "new_weapons": v0.get("new_weapons", []),
    }


def migrate_news(v0):
    updated = v0["updated_at"]
    items = []
    for it in v0["items"]:
        match = STEAM_ID_RE.search(it["url"])
        item_id = match.group(1) if match else f"{it['title']}|{it['date']}"
        items.append(
            {
                "id": item_id,
                "title": it["title"],
                "summary": it["summary"],
                "url": it["url"],
                "date": it["date"],
                "feed": it.get("feed", ""),
                "kind": it["kind"],
            }
        )
    return {
        "schema_version": 1,
        "generated_at": updated,
        "last_success_at": updated,
        "status": v0.get("status", "verified"),
        "sources": [
            {"id": "steam-news",
             "url": "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2507950",
             "fetched_at": updated, "status": "ok"}
        ],
        "counts": v0["counts"],
        "items": items,
    }


def build_history():
    days = []
    for date in sorted(KNOWN_DAYS):
        days.append(
            {
                "date": date,
                "status": "verified",
                "sources": ["deltaforcetools", "aimsector"],
                "codes": KNOWN_DAYS[date],
            }
        )
    return {"schema_version": 1, "month": "2026-12", "days": days}


def main(argv):
    v0_dir = Path(argv[1]) if len(argv) > 1 else Path(".")
    out_dir = Path(argv[2]) if len(argv) > 2 else Path(__file__).resolve().parent.parent / "data"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "history").mkdir(exist_ok=True)

    jobs = [
        ("room-codes.json", migrate_room_codes),
        ("weapons-feed.json", migrate_weapons),
        ("news-feed.json", migrate_news),
    ]
    for name, fn in jobs:
        src = v0_dir / name
        data = json.loads(src.read_text(encoding="utf-8"))
        out = fn(data)
        (out_dir / name).write_text(
            json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"wrote {out_dir / name}")

    hist = build_history()
    (out_dir / "history" / "2026-12.json").write_text(
        json.dumps(hist, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"wrote {out_dir / 'history' / '2026-12.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
