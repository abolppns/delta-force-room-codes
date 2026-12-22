#!/usr/bin/env python3
"""Delta Watch — search index generator (Fixes 7).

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


FA_WORDS = {
    "red": "قرمز", "gold": "طلایی", "purple": "بنفش", "blue": "آبی",
    "green": "سبز", "white": "سفید", "assault": "تهاجمی",
    "support": "پشتیبانی", "recon": "شناسایی", "engineer": "مهندس",
    "helmet": "کلاه", "vest": "جلیقه", "rig": "تجهیزات سینه",
    "backpack": "کوله", "meds": "دارو", "repair": "تعمیر",
    "zero-dam": "زیرو دم", "layali-grove": "لایالی گروو",
    "space-city": "اسپیس سیتی", "tide-prison": "تاید پریزون",
    "brakkesh": "براکش", "az3": "AZ3",
}
MAP_EN = {"zero-dam": "Zero Dam", "layali-grove": "Layali Grove",
          "space-city": "Space City", "tide-prison": "Tide Prison",
          "brakkesh": "Brakkesh", "az3": "AZ3"}


def _detail(item, item_type):
    """Short bilingual detail line for the result card."""
    en, fa = [], []
    def add(e, f=None):
        if e:
            en.append(str(e)); fa.append(str(f if f is not None else FA_WORDS.get(str(e), e)))
    if item_type == "keycard":
        area = item.get("area") or {}
        add(MAP_EN.get(item.get("map")), FA_WORDS.get(item.get("map")))
        add(area.get("en"), area.get("fa"))
        add(item.get("rarity"))
    elif item_type == "operator":
        add(item.get("class"))
        real = item.get("real_name") or {}
        add(real.get("en"), real.get("fa"))
    elif item_type == "weapon":
        add(item.get("class")); add(item.get("ammo"))
    elif item_type == "ammo":
        add(item.get("caliber"))
        if item.get("penetration_level"):
            add(f"Pen {item['penetration_level']}", f"نفوذ {item['penetration_level']}")
    elif item_type == "fish":
        spots = item.get("distribution") or []
        if spots:
            add(MAP_EN.get(spots[0].get("map")), FA_WORDS.get(spots[0].get("map")))
    elif item_type == "blacksite":
        if item.get("max_level"):
            add(f"Max level {item['max_level']}", f"سطح نهایی {item['max_level']}")
    elif item_type == "collectible":
        add(item.get("category")); add(item.get("rarity"))
    elif item_type == "crafting":
        add(item.get("output_category"))
        if item.get("makes_per_craft"):
            add(f"Makes {item['makes_per_craft']}", f"ساخت {item['makes_per_craft']} عدد")
    elif item_type == "gear":
        add(item.get("slot")); add(item.get("rarity"))
        if item.get("protection_level"):
            add(f"Level {item['protection_level']}", f"سطح {item['protection_level']}")
    elif item_type == "consumable":
        add(item.get("type")); add(item.get("rarity"))
    if not en:
        return None
    return {"en": " · ".join(en), "fa": " · ".join(fa)}


# Site pages as searchable entries, so «چرخش» finds the rotation page
# (Spider screenshot 2026-12-13: it found nothing).
PAGES = [
    ("Map rotation", "چرخش نقشه‌ها", "rotation.html",
     ["چرخش", "rotation", "نقشه فعال", "active map"],
     "Active maps now and next", "نقشه‌های فعال الان و بعدی"),
    ("Door codes", "کد درها", "codes.html",
     ["کد در", "کد روزانه", "door code", "daily code", "اتاق کد", "code room", "راهنمای اتاق کد"],
     "Today's codes + code-room guides", "کدهای امروز و راهنمای اتاق کد"),
    ("Weapon builds", "بیلدها", "builds.html",
     ["بیلد", "کد ساخت", "build code", "gun code", "ساخت اسلحه"],
     "Build codes, copy in one tap", "کد ساخت اسلحه با کپی یک‌لمسی"),
    ("Code history", "تاریخچه کدها", "history.html",
     ["تاریخچه", "کد قبلی", "history", "7 days", "هفت روز"],
     "Past codes, last 7 days", "کدهای گذشته و هفت روز اخیر"),
    ("Assistant", "دستیار", "assistant.html",
     ["دستیار", "assistant", "چت", "هوش مصنوعی"],
     "Ask about the game data", "درباره داده‌های بازی بپرس"),
    ("News", "خبرها", "news.html", ["خبر", "news"], "Latest updates", "آخرین خبرها"),
    ("Missions & Quests", "مأموریت‌ها", "missions.html",
     ["مأموریت", "کوئست", "missions", "quests", "دستور عملیات"],
     "Mission guides, verified steps", "راهنمای مأموریت‌ها"),
    ("Operations maps", "نقشه‌های عملیات", "operations.html",
     ["نقشه", "maps", "عملیات"], "All six Operations maps", "هر شش نقشه عملیات"),
    ("Warfare", "وارفر", "warfare.html", ["وارفر", "warfare"],
     "14 Warfare maps", "چهارده نقشه وارفر"),
    # v48 (audit M3): the six Operations map pages themselves, so
    # "zero dam" / "زیرو دم" finds the map before treasure-map items.
    ("Zero Dam", "زیرو دم", "ops-zero-dam.html",
     ["zero", "dam", "سد", "زیرو", "زیرودم", "zero dam map", "نقشه زیرو دم"],
     "Operations map: markers, keycards, code room",
     "نقشه عملیات: نشانگرها، کی‌کارت‌ها، اتاق کد"),
    ("Layali Grove", "لایالی گروو", "ops-layali-grove.html",
     ["layali", "grove", "لایالی", "longbow valley", "نقشه لایالی"],
     "Operations map: markers, keycards, code room",
     "نقشه عملیات: نشانگرها، کی‌کارت‌ها، اتاق کد"),
    ("Space City", "اسپیس سیتی", "ops-space-city.html",
     ["space", "city", "spaceport", "اسپیس", "اسپیس سیتی", "نقشه اسپیس سیتی"],
     "Operations map: markers, keycards, code room",
     "نقشه عملیات: نشانگرها، کی‌کارت‌ها، اتاق کد"),
    ("Tide Prison", "تاید پریزون", "ops-tide-prison.html",
     ["tide", "prison", "زندان", "تاید", "نقشه تاید پریزون"],
     "Operations map: markers, keycards, code room",
     "نقشه عملیات: نشانگرها، کی‌کارت‌ها، اتاق کد"),
    ("Brakkesh", "براکش", "ops-brakkesh.html",
     ["brakkesh", "bakshe", "براکش", "نقشه براکش"],
     "Operations map: markers, keycards, code room",
     "نقشه عملیات: نشانگرها، کی‌کارت‌ها، اتاق کد"),
    ("AZ3", "AZ3", "ops-az3.html",
     ["az3", "az 3", "ای زد ۳", "نقشه az3"],
     "Operations map: markers, keycards, code room",
     "نقشه عملیات: نشانگرها، کی‌کارت‌ها، اتاق کد"),
    ("Tools", "ابزارها", "tools.html",
     ["ابزار", "tools", "ماشین حساب", "calculator"],
     "Loot profit calculator + route planner",
     "ماشین‌حساب سود لوت و برنامه‌ریز مسیر"),
    ("My squad & favorites", "تیم من و علاقه‌مندی‌ها", "squad.html",
     ["تیم", "squad", "برنامه تیم", "علاقه مندی", "favorites", "پشتیبان",
      "backup", "اعلان", "notifications"],
     "Squad planner, favorites, notifications, backup",
     "برنامه‌ریز تیم، علاقه‌مندی‌ها، اعلان و پشتیبان"),
    ("Loot profit calculator", "ماشین‌حساب سود لوت", "tools.html",
     ["سود لوت", "سود", "ضرر", "سر به سر", "loot profit", "break even",
      "تکلا", "tekla"],
     "Net profit, break-even loot, margin",
     "سود خالص، لوت سر‌به‌سر و حاشیه سود"),
    ("Route planner", "برنامه‌ریز مسیر", "tools.html",
     ["مسیر", "روت", "route", "برنامه مسیر", "خروج امن", "extract"],
     "Suggested stops from map markers",
     "توقف‌های پیشنهادی از نشانگرهای نقشه"),
]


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
            detail = _detail(item, item_type)
            if detail:
                entry["d"] = detail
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
    for en, fa, url, aliases, d_en, d_fa in PAGES:
        entries.append({"n": {"en": en, "fa": fa}, "t": "page", "u": url,
                        "a": aliases, "d": {"en": d_en, "fa": d_fa}})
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
