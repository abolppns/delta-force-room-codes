"""Delta Watch — Fixes 2: own SVG icons for the Database pages.

Asserts that every icon id referenced by the 7 Database renderers
(fishing, collectibles, gear, consumables, ammo-chart, blacksite,
crafting) exists as a <symbol> in web/assets/icons/icons.svg, that the
34 new symbols follow the existing sprite style, that the sprite has
no raster or remote references, and that each icon map covers every
value present in its data file (so no item can render a broken <use>).

Note: the stroke-width assertion is scoped to the 34 new symbols.
One pre-existing symbol, icon-check, uses stroke-width 2.2 and is
grandfathered in; it is not part of this fix round.
"""

import json
import re
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPRITE = ROOT / "web" / "assets" / "icons" / "icons.svg"
JS_DIR = ROOT / "web" / "assets" / "js"
DATA_DIR = ROOT / "data"

PAGES = ["fishing", "collectibles", "gear", "consumables",
         "ammo-chart", "blacksite", "crafting"]

NEW_ICONS = {
    # Collectibles categories (11).
    "icon-cat-household-item", "icon-cat-medical-item",
    "icon-cat-craftwork", "icon-cat-tool-material",
    "icon-cat-energy-fuel", "icon-cat-electronic-product",
    "icon-cat-food-drink", "icon-cat-intel", "icon-cat-dfg-109",
    "icon-cat-fish", "icon-cat-rare-fish",
    # Fish by rarity tier (6).
    "icon-fish-white", "icon-fish-green", "icon-fish-blue",
    "icon-fish-purple", "icon-fish-gold", "icon-fish-red",
    # Gear slots (4).
    "icon-gear-helmet", "icon-gear-vest", "icon-gear-rig",
    "icon-gear-backpack",
    # Consumable types (2).
    "icon-cons-meds", "icon-cons-repair",
    # Ammo (1).
    "icon-ammo-bullet",
    # Black Site facilities (9; benches and divisions share).
    "icon-fac-hq", "icon-fac-division", "icon-fac-bench",
    "icon-fac-pharmacy", "icon-fac-stash", "icon-fac-range",
    "icon-fac-diving", "icon-fac-collection", "icon-fac-decon",
    # Crafting (1).
    "icon-craft",
}

OLD_COUNT = 38  # symbols already in the sprite before Fixes 2.


def _symbols():
    root = ET.fromstring(SPRITE.read_text(encoding="utf-8"))
    ns = {"svg": "http://www.w3.org/2000/svg"}
    return {s.get("id"): s
            for s in root.findall("svg:symbol", ns)}


def _js_text(page):
    return (JS_DIR / (page + ".js")).read_text(encoding="utf-8")


def _icon_map(js, var):
    """Parse `"key": "icon-..."` pairs out of a `var NAME = {...};` block."""
    start = js.index(var + " = {")
    end = js.index("};", start)
    block = js[start:end]
    return dict(re.findall(r'"([^"]+)":\s*"(icon-[^"]+)"', block))


class TestFixes2Icons(unittest.TestCase):
    def setUp(self):
        self.symbols = _symbols()
        self.sprite_text = SPRITE.read_text(encoding="utf-8")

    def test_new_symbol_count(self):
        self.assertEqual(len(NEW_ICONS), 34)
        self.assertTrue(NEW_ICONS <= set(self.symbols),
                        f"missing new icons: {NEW_ICONS - set(self.symbols)}")
        # Fixes2 item 3 (music toggle) added icon-music after the icons
        # round landed, Fixes 9 added icon-arrow-up (back-to-top), and
        # Section 2 codes added icon-share + icon-bell;
        # the sprite now holds 38 + 34 + 4 symbols.
        self.assertIn("icon-music", self.symbols)
        self.assertIn("icon-arrow-up", self.symbols)
        self.assertIn("icon-share", self.symbols)
        self.assertIn("icon-bell", self.symbols)
        self.assertEqual(len(self.symbols), OLD_COUNT + len(NEW_ICONS) + 4)

    def test_new_symbols_follow_sprite_style(self):
        for icon_id in sorted(NEW_ICONS):
            sym = self.symbols[icon_id]
            self.assertEqual(sym.get("viewBox"), "0 0 24 24", icon_id)
            self.assertEqual(sym.get("stroke-width"), "1.8", icon_id)
            self.assertEqual(sym.get("stroke"), "currentColor", icon_id)
            self.assertEqual(sym.get("fill"), "none", icon_id)
            self.assertEqual(sym.get("stroke-linecap"), "round", icon_id)
            self.assertEqual(sym.get("stroke-linejoin"), "round", icon_id)
            # Every new symbol must actually draw something.
            self.assertTrue(len(list(sym)) >= 1, icon_id)

    def test_all_symbols_have_24_viewbox(self):
        for icon_id, sym in self.symbols.items():
            self.assertEqual(sym.get("viewBox"), "0 0 24 24", icon_id)

    def test_no_raster_or_remote_references(self):
        self.assertNotIn("<image", self.sprite_text)
        self.assertIsNone(re.search(r'(?:href|src)\s*=\s*"https?://',
                                    self.sprite_text))
        self.assertNotIn("url(", self.sprite_text)
        self.assertIsNone(re.search(r'\.(png|jpg|jpeg|gif|webp|avif)\b',
                                    self.sprite_text, re.I))

    def test_every_js_icon_reference_resolves(self):
        for page in PAGES:
            js = _js_text(page)
            refs = {r for r in
                    re.findall(r'"(icon-[a-z0-9-]+)"', js)
                    if not r.endswith("-")}  # skip "icon-fish-" prefix
            # Fishing builds its id dynamically ("icon-fish-" + tier).
            if page == "fishing":
                self.assertIn("icon-fish-", js)
                rarities = {t["rarity"] for f in
                            json.loads((DATA_DIR / "fishing.json")
                                       .read_text(encoding="utf-8"))["fish"]
                            for t in f["tiers"]}
                refs |= {"icon-fish-" + r for r in rarities}
            self.assertTrue(refs, f"{page}: no icon references found")
            self.assertTrue(refs <= set(self.symbols),
                            f"{page}: unresolved icons: "
                            f"{refs - set(self.symbols)}")

    def test_each_page_uses_a_new_icon(self):
        for page in PAGES:
            js = _js_text(page)
            used_new = NEW_ICONS & set(re.findall(r'"(icon-[a-z0-9-]+)"', js))
            if page == "fishing":
                # Dynamic id: the file must name the tier prefix and
                # the six tier icons must exist (checked above).
                self.assertIn("icon-fish-", js)
                continue
            self.assertTrue(used_new,
                            f"{page}: no new Fixes 2 icon referenced")

    def test_collectibles_map_covers_all_categories(self):
        data = json.loads((DATA_DIR / "collectibles.json")
                          .read_text(encoding="utf-8"))
        categories = {i["category"] for i in data["items"]}
        mapping = _icon_map(_js_text("collectibles"), "CATEGORY_ICONS")
        self.assertEqual(set(mapping), categories)
        self.assertTrue(set(mapping.values()) <= set(self.symbols))
        self.assertTrue(set(mapping.values()) <= NEW_ICONS)

    def test_gear_map_covers_all_slots(self):
        data = json.loads((DATA_DIR / "gear.json")
                          .read_text(encoding="utf-8"))
        slots = {i["slot"] for i in data["gear"]}
        mapping = _icon_map(_js_text("gear"), "SLOT_ICONS")
        self.assertEqual(set(mapping), slots)
        self.assertTrue(set(mapping.values()) <= set(self.symbols))

    def test_consumables_map_covers_all_types(self):
        data = json.loads((DATA_DIR / "consumables.json")
                          .read_text(encoding="utf-8"))
        types = {i["type"] for i in data["consumables"]}
        mapping = _icon_map(_js_text("consumables"), "TYPE_ICONS")
        self.assertEqual(set(mapping), types)
        self.assertTrue(set(mapping.values()) <= set(self.symbols))

    def test_blacksite_map_covers_all_facilities(self):
        data = json.loads((DATA_DIR / "blacksite.json")
                          .read_text(encoding="utf-8"))
        slugs = {f["slug"] for f in data["facilities"]}
        mapping = _icon_map(_js_text("blacksite"), "FACILITY_ICONS")
        self.assertEqual(set(mapping), slugs)
        self.assertTrue(set(mapping.values()) <= set(self.symbols))

    def test_crafting_map_covers_all_output_categories(self):
        data = json.loads((DATA_DIR / "crafting.json")
                          .read_text(encoding="utf-8"))
        cats = {r["output_category"] for r in data["recipes"]}
        mapping = _icon_map(_js_text("crafting"), "OUTPUT_ICONS")
        self.assertEqual(set(mapping), cats)
        self.assertTrue(set(mapping.values()) <= set(self.symbols))
        # The fallback for an unknown future category is the craft icon.
        self.assertIn('"icon-craft"', _js_text("crafting"))

    def test_ammo_uses_one_shared_bullet_icon(self):
        js = _js_text("ammo-chart")
        self.assertIn('DFT.icon("icon-ammo-bullet")', js)
        calibers = {r["caliber"] for r in
                    json.loads((DATA_DIR / "ammo-chart.json")
                               .read_text(encoding="utf-8"))["rounds"]}
        self.assertEqual(len(calibers), 21)  # one icon, not 21

    def test_no_innerhtml_in_wired_pages(self):
        for page in PAGES:
            self.assertNotIn("innerHTML", _js_text(page), page)


if __name__ == "__main__":
    unittest.main()
