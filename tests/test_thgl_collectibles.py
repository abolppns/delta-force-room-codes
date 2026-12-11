#!/usr/bin/env python3
"""Delta Force Tracker — th.gl collectibles tests.

Run from the repo root:

  python3 -m unittest tests.test_thgl_collectibles -v

Covers: the new data file against its schema (via the stdlib
tests/validate.py CLI), the count (816 items, per-category counts
matching th.gl's own filter totals), the null field pattern (rarity,
weight, size, price are null only where th.gl publishes none — verified
on 13 item pages), the source pattern (pickup with map + area hint,
Auction House / Tekniq Alloy, fishing for the 28 fish), the Persian
names (translation methods, 36 names deliberately kept in English),
the i18n key file (identical en/fa sets, every key the new JS uses is
defined), and the new page (drawer nav copied verbatim from
weapons.html, no innerHTML and no external URLs in the new JS, 50-card
pagination so 816 rows never hit the DOM at once).

No network is used: every test reads the local data/, schemas/,
web/ files, or the i18n key file and translation module under
~/workspace/delta-force-v2/thgl-additions/ (resolved relative to this
repo's parent tree).
"""

import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# The i18n keys and the translation module live outside the staging
# tree until the coordinator merges them; resolve them relative to
# the delta-force-v2 work tree.
ADDITIONS = ROOT.parent.parent / "thgl-additions"
I18N_FILE = ADDITIONS / "i18n-collectibles.json"
sys.path.insert(0, str(ADDITIONS))

DATA = ROOT / "data" / "collectibles.json"
SCHEMA = ROOT / "schemas" / "collectibles.schema.json"

CATEGORIES = {
    "household-item": 129, "medical-item": 40, "craftwork": 258,
    "tool-material": 62, "energy-fuel": 38, "electronic-product": 89,
    "food-drink": 1, "intel": 165, "dfg-109": 6,
    "fish": 12, "rare-fish": 16,
}
RARITIES = {"white", "green", "blue", "purple", "gold", "red"}
MAPS = {"zero-dam", "layali-grove", "space-city",
        "tide-prison", "brakkesh", "az3"}


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


class TestSchema(unittest.TestCase):
    def test_collectibles_validates(self):
        r = subprocess.run(
            [sys.executable, "tests/validate.py",
             str(SCHEMA), str(DATA)],
            cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class TestData(unittest.TestCase):
    def setUp(self):
        self.data = load(DATA)

    def test_envelope(self):
        self.assertEqual(self.data["schema_version"], 1)
        self.assertEqual(self.data["status"], "verified")
        self.assertEqual(len(self.data["sources"]), 1)
        src = self.data["sources"][0]
        self.assertEqual(src["id"], "th-gl-collectibles")
        self.assertEqual(src["status"], "ok")
        self.assertEqual(src["url"],
                         "https://deltaforce.th.gl/db/collectibles")
        self.assertIn("Reference Price", self.data["data_note"])

    def test_816_items(self):
        items = self.data["items"]
        self.assertEqual(len(items), 816)
        self.assertEqual(len({it["slug"] for it in items}), 816)
        self.assertEqual(len({it["thgl_id"] for it in items}), 816)
        for it in items:
            self.assertRegex(it["slug"], r"^[a-z0-9-]+$")
            self.assertRegex(it["thgl_id"], r"^item_\d+$")

    def test_category_counts_match_thgl(self):
        from collections import Counter
        counts = Counter(it["category"] for it in self.data["items"])
        self.assertEqual(dict(counts), CATEGORIES)

    def test_rarity_nulls_only_where_thgl_has_none(self):
        """66 items have no rarity: 64 Craftwork + 2 Dfg 109. Verified
        on the Colorful Vyronie item page (no rarity badge at all)."""
        nulls = [it for it in self.data["items"] if it["rarity"] is None]
        self.assertEqual(len(nulls), 66)
        for it in nulls:
            self.assertIn(it["category"], ("craftwork", "dfg-109"), it["slug"])
        for it in self.data["items"]:
            if it["rarity"] is not None:
                self.assertIn(it["rarity"], RARITIES)

    def test_null_counts(self):
        """Weight null 21 (20 list entries without a weight segment +
        the Weapon Unlock Token), size null 1 (Weapon Unlock Token
        only), price null 10 (8 weight+size-only items, Lucky Wood
        Sculpture, Weapon Unlock Token). Each verified on its item
        page: no Weight box / no Reference Price box / no boxes."""
        items = self.data["items"]
        self.assertEqual(sum(1 for it in items if it["weight_kg"] is None), 21)
        self.assertEqual(sum(1 for it in items if it["size"] is None), 1)
        self.assertEqual(sum(1 for it in items if it["reference_price"] is None), 10)
        for it in items:
            if it["weight_kg"] is not None:
                # 0 kg is genuine: the 15 household "Card - *" items
                # weigh 0 kg on th.gl (verified on the Card - Ace page).
                self.assertGreaterEqual(it["weight_kg"], 0)
            if it["size"] is not None:
                self.assertRegex(it["size"], r"^\d+×\d+$")
            if it["reference_price"] is not None:
                self.assertGreater(it["reference_price"], 0)
        zero_weight = [it for it in items if it["weight_kg"] == 0]
        self.assertEqual(len(zero_weight), 15)
        for it in zero_weight:
            self.assertTrue(it["name"]["en"].startswith("Card - "), it["slug"])

    def test_sources_pattern(self):
        """pickup carries map + area hint; auction_house / tekniq_alloy
        / fishing carry neither. 368 items list no source at all."""
        empty = 0
        kinds = set()
        for it in self.data["items"]:
            if not it["sources"]:
                empty += 1
                continue
            for src in it["sources"]:
                kinds.add(src["kind"])
                if src["kind"] == "pickup":
                    self.assertIn(src["map"], MAPS, it["slug"])
                    self.assertTrue(src["area"]["en"], it["slug"])
                    self.assertTrue(src["area"]["fa"], it["slug"])
                else:
                    self.assertIsNone(src["map"], it["slug"])
                    self.assertIsNone(src["area"], it["slug"])
        self.assertEqual(empty, 368)
        self.assertEqual(kinds, {"pickup", "auction_house",
                                 "tekniq_alloy", "fishing"})

    def test_fish_items_point_to_fishing(self):
        """The 28 fish items have a single 'fishing' source: their
        item pages link to Fishing instead of listing a Pick-Up
        source (verified on the Tilapia page)."""
        fish = [it for it in self.data["items"]
                if it["category"] in ("fish", "rare-fish")]
        self.assertEqual(len(fish), 28)
        for it in fish:
            self.assertEqual(it["sources"],
                             [{"kind": "fishing", "map": None, "area": None}],
                             it["slug"])

    def test_spot_checks_against_item_pages(self):
        """Values pinned from the 13 item pages fetched 2026-12-10."""
        by_slug = {it["slug"]: it for it in self.data["items"]}
        detergent = by_slug["laundry-detergent"]
        self.assertEqual(
            (detergent["rarity"], detergent["weight_kg"], detergent["size"],
             detergent["reference_price"]),
            ("white", 0.5, "1×1", 1035))
        self.assertEqual(detergent["sources"], [{
            "kind": "pickup", "map": "layali-grove",
            "area": {"en": "Desert Trails Farm",
                     "fa": "مزرعه مسیرهای بیابانی"}}])
        # Insect Repellent: no weight on the list or the item page.
        repellent = by_slug["insect-repellent"]
        self.assertIsNone(repellent["weight_kg"])
        self.assertEqual((repellent["size"], repellent["reference_price"]),
                         ("1×1", 1871))
        # Weapon Unlock Token: no weight, size, price or source at all.
        token = by_slug["weapon-unlock-token"]
        self.assertEqual(
            (token["rarity"], token["weight_kg"], token["size"],
             token["reference_price"], token["sources"]),
            ("white", None, None, None, []))
        # Colorful Vyronie: no rarity anywhere.
        self.assertIsNone(by_slug["colorful-vyronie"]["rarity"])
        # Lucky Wood Sculpture: no price, two Pick-Up sources.
        sculpture = by_slug["lucky-wood-sculpture"]
        self.assertIsNone(sculpture["reference_price"])
        self.assertEqual(
            [(s["kind"], s["map"]) for s in sculpture["sources"]],
            [("pickup", "layali-grove"), ("pickup", "space-city")])
        # Tear of the Ocean: the odd 'All Maps' area hint under Tide
        # Prison is what th.gl publishes — kept as-is.
        tear = by_slug["tear-of-the-ocean"]
        self.assertEqual(tear["reference_price"], 10881088)
        self.assertEqual(tear["sources"][0]["area"]["en"], "All Maps")
        self.assertEqual(tear["sources"][0]["map"], "tide-prison")
        # Relay / SSD pin the blue / purple colour mapping.
        self.assertEqual(by_slug["relay"]["rarity"], "blue")
        self.assertEqual(by_slug["ssd"]["rarity"], "purple")

    def test_persian_names(self):
        """Every item has a Persian name; 36 are deliberately kept in
        English (proper nouns, event/collab names, figurines) and the
        translation module must agree with the data file for all 816."""
        import translate_names
        kept = []
        for it in self.data["items"]:
            self.assertTrue(it["name"]["fa"], it["slug"])
            self.assertTrue(it["name"]["en"], it["slug"])
            fa, method = translate_names.translate(it["name"]["en"])
            self.assertEqual(fa, it["name"]["fa"], it["slug"])
            if fa == it["name"]["en"]:
                kept.append(it["name"]["en"])
        self.assertEqual(len(kept), 36)
        self.assertEqual(set(kept), translate_names.KEPT_ENGLISH)


class TestI18n(unittest.TestCase):
    def test_key_file_identical_sets(self):
        self.assertTrue(I18N_FILE.exists(), I18N_FILE)
        keys = load(I18N_FILE)
        self.assertEqual(set(keys["en"]), set(keys["fa"]))
        self.assertTrue(all(keys["en"].values()))
        self.assertTrue(all(keys["fa"].values()))

    def test_every_js_key_is_defined(self):
        """Every DFT.t() key in the new JS file must exist either in
        the new key file or in the site's existing i18n."""
        keys = load(I18N_FILE)
        existing = load(ROOT / "web" / "i18n" / "en.json")

        def flat(obj, prefix=""):
            out = set()
            for key, value in obj.items():
                full = prefix + key
                if isinstance(value, dict):
                    out |= flat(value, full + ".")
                else:
                    out.add(full)
            return out

        defined = set(keys["en"]) | flat(existing)
        text = (ROOT / "web" / "assets" / "js" / "collectibles.js").read_text(encoding="utf-8")
        used = set(re.findall(r'DFT\.t\("([^"]+)"', text))
        dynamic_ok = set()
        for key in used:
            if key in defined:
                continue
            if key == "collectibles.category.":
                dynamic_ok.add(key)
                for cat in CATEGORIES:
                    self.assertIn("collectibles.category." + cat, keys["en"])
            elif key == "collectibles.rarity.":
                dynamic_ok.add(key)
                for rarity in RARITIES:
                    self.assertIn("collectibles.rarity." + rarity, keys["en"])
            elif key == "maps.":
                # Concatenation prefix in collectibles.js ("maps." +
                # MAP_KEY[value]); the real keys are checked below.
                dynamic_ok.add(key)
                for map_key in ("maps.zero_dam", "maps.layali",
                                "maps.space_city", "maps.tide_prison",
                                "maps.brakkesh", "maps.az3"):
                    self.assertIn(map_key, flat(existing["maps"], "maps."))
            elif key.startswith("maps."):
                dynamic_ok.add(key)
                self.assertIn(key, flat(existing["maps"], "maps."))
        missing = used - defined - dynamic_ok
        self.assertEqual(missing, set())


class TestPage(unittest.TestCase):
    def test_drawer_copied_verbatim(self):
        weapons = (ROOT / "web" / "weapons.html").read_text(encoding="utf-8")
        drawer = weapons[weapons.index('<div class="drawer-backdrop"'):
                         weapons.index("\n<main id=\"main\">")]
        text = (ROOT / "web" / "collectibles.html").read_text(encoding="utf-8")
        # The only allowed difference is aria-current="page": each page
        # marks its own link as current, so it is stripped before
        # comparing. (Nav links are now added centrally, so the drawer
        # does contain collectibles.html — that is expected.)
        drawer = drawer.replace(' aria-current="page"', "")
        text = text.replace(' aria-current="page"', "")
        self.assertIn(drawer, text)

    def test_no_inner_html_or_external_urls_in_js(self):
        text = (ROOT / "web" / "assets" / "js" / "collectibles.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", text)
        self.assertNotRegex(text, r"https?://")

    def test_page_references_its_scripts(self):
        text = (ROOT / "web" / "collectibles.html").read_text(encoding="utf-8")
        self.assertIn('src="assets/js/collectibles.js"', text)
        self.assertIn('src="assets/js/app.js"', text)
        self.assertIn("Content-Security-Policy", text)

    def test_pagination(self):
        """40 cards per page, sliced from the filtered list — 816 rows
        never hit the DOM at once. Fixes 9 lowered this from 50: 50
        compact cards measured 9,591px tall at 390px, over the
        ~8,000px first-load budget; 40 cards measure ~7,100px."""
        text = (ROOT / "web" / "assets" / "js" / "collectibles.js").read_text(encoding="utf-8")
        self.assertIn("PAGE_SIZE = 40", text)
        self.assertIn(".slice(start, start + PAGE_SIZE)", text)


if __name__ == "__main__":
    unittest.main()
