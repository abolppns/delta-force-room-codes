#!/usr/bin/env python3
"""Delta Force Tracker — th.gl crafting + gear + consumables tests.

Run from the repo root:

  python3 -m unittest tests.test_thgl_crafting_gear -v

Covers: all three new data files against their schemas (via the
stdlib tests/validate.py CLI), counts (232 recipes / 115 gear /
38 consumables), the per-category field pattern — helmets and vests
carry protection level, durability and protected parts while rigs
and backpacks do not (confirmed on a second sample per category,
per the survey's open item) — with the genuine th.gl exceptions
pinned (4 helmets with no listed price, 30 gear + 8 consumables
with no listed source, 3 placeholder entries); the two survey
sample pins (.300 BLK FMJ and 1P-29 Russian 3x Sight recipes,
Steel Helmet, Sports Backpack, Basic Injector, DIY Helmet Repair
Kit); the i18n key file (identical en/fa sets, every key the new
JS uses is defined); and the new pages (drawer nav copied verbatim
from weapons.html, no innerHTML and no external URLs in the new JS).

No network is used: every test reads the local data/, schemas/,
web/ files, or the i18n key file under ~/workspace/delta-force-v2/
thgl-additions/ (resolved relative to this repo's parent tree).
"""

import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# The i18n keys live outside the staging tree until the coordinator
# merges them; resolve them relative to the delta-force-v2 work tree.
I18N_FILE = ROOT.parent.parent / "thgl-additions" / "i18n-crafting-gear.json"

CRAFTING = ROOT / "data" / "crafting.json"
GEAR = ROOT / "data" / "gear.json"
CONSUMABLES = ROOT / "data" / "consumables.json"
CRAFTING_SCHEMA = ROOT / "schemas" / "crafting.schema.json"
GEAR_SCHEMA = ROOT / "schemas" / "gear.schema.json"
CONSUMABLES_SCHEMA = ROOT / "schemas" / "consumables.schema.json"

RARITIES = {"white", "green", "blue", "purple", "gold", "red"}
GEAR_SLOTS = {"helmet": 36, "vest": 29, "rig": 21, "backpack": 29}
CONS_TYPES = {"meds": 30, "repair": 8}


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


class TestSchemas(unittest.TestCase):
    def test_crafting_validates(self):
        r = subprocess.run(
            [sys.executable, "tests/validate.py",
             str(CRAFTING_SCHEMA), str(CRAFTING)],
            cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_gear_validates(self):
        r = subprocess.run(
            [sys.executable, "tests/validate.py",
             str(GEAR_SCHEMA), str(GEAR)],
            cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_consumables_validates(self):
        r = subprocess.run(
            [sys.executable, "tests/validate.py",
             str(CONSUMABLES_SCHEMA), str(CONSUMABLES)],
            cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class TestEnvelopes(unittest.TestCase):
    def test_envelopes(self):
        for path in (CRAFTING, GEAR, CONSUMABLES):
            data = load(path)
            self.assertEqual(data["schema_version"], 1, path)
            self.assertEqual(data["status"], "verified", path)
            self.assertTrue(data["sources"], path)
            for src in data["sources"]:
                self.assertIn("id", src)
                self.assertIn("fetched_at", src)
                self.assertEqual(src["status"], "ok")
                self.assertTrue(src["url"].startswith("https://deltaforce.th.gl/"))


class TestCraftingData(unittest.TestCase):
    def setUp(self):
        self.data = load(CRAFTING)

    def test_232_recipes(self):
        recipes = self.data["recipes"]
        self.assertEqual(len(recipes), 232)
        self.assertEqual(len({r["item_id"] for r in recipes}), 232)
        self.assertEqual(len({r["slug"] for r in recipes}), 232)

    def test_recipe_field_pattern(self):
        """Every recipe: makes >= 1, at least one station, direct and
        raw materials non-empty with counts > 0. No craft time is
        published on the recipe pages, so none is stored anywhere."""
        total_mats = 0
        total_raw = 0
        stations = set()
        for recipe in self.data["recipes"]:
            self.assertGreaterEqual(recipe["makes_per_craft"], 1, recipe["slug"])
            self.assertTrue(recipe["stations"], recipe["slug"])
            self.assertTrue(recipe["materials"], recipe["slug"])
            self.assertTrue(recipe["raw_materials"], recipe["slug"])
            self.assertNotIn("craft_time", recipe)
            for mat in recipe["materials"] + recipe["raw_materials"]:
                self.assertGreater(mat["count"], 0, recipe["slug"])
                self.assertTrue(mat["name"], recipe["slug"])
                self.assertRegex(mat["item_id"], r"^item_\d+$")
            for station in recipe["stations"]:
                self.assertRegex(station["id"], r"^bs_\d+$")
                self.assertTrue(station["name"])
                stations.add(station["name"])
            total_mats += len(recipe["materials"])
            total_raw += len(recipe["raw_materials"])
        self.assertGreater(total_mats, 232)
        self.assertGreater(total_raw, 232)
        # Stations are Black Site facilities; the two sampled ones
        # (Workbench, Cyber Warfare Division) must be among them.
        self.assertIn("Workbench", stations)
        self.assertIn("Cyber Warfare Division", stations)

    def test_sample_300blk_fmj(self):
        """Survey sample 1: one craft makes 180 from 2x Intermediate
        Ammo Parts, 1x Cordless Portable Drill, 1x Basic Fuel."""
        recipe = next(r for r in self.data["recipes"]
                      if r["item_id"] == "item_37280400001")
        self.assertEqual(recipe["name"]["en"], ".300 BLK FMJ")
        self.assertEqual(recipe["makes_per_craft"], 180)
        self.assertEqual([s["name"] for s in recipe["stations"]], ["Workbench"])
        self.assertEqual(
            sorted((m["name"], m["count"]) for m in recipe["materials"]),
            sorted([("Intermediate Ammo Parts", 2),
                    ("Cordless Portable Drill", 1),
                    ("Basic Fuel", 1)]))
        self.assertEqual(
            sorted((m["name"], m["count"]) for m in recipe["raw_materials"]),
            sorted([("Intermediate Ammo Parts", 2),
                    ("Cordless Portable Drill", 1),
                    ("Basic Fuel", 1)]))

    def test_sample_1p29_sight(self):
        """Second sample: a non-ammo recipe, different station."""
        recipe = next(r for r in self.data["recipes"]
                      if r["item_id"] == "item_13110000072")
        self.assertEqual(recipe["name"]["en"], "1P-29 Russian 3x Sight")
        self.assertEqual(recipe["makes_per_craft"], 1)
        self.assertEqual([s["name"] for s in recipe["stations"]],
                         ["Cyber Warfare Division"])
        self.assertEqual(
            sorted((m["name"], m["count"]) for m in recipe["materials"]),
            sorted([("Firearm Parts", 1), ("Wood Board", 1),
                    ("LED Light", 3)]))

    def test_recipe_names_stay_english(self):
        """Recipe outputs are in-game item names with no official
        Persian form — fa is the English name, by design."""
        for recipe in self.data["recipes"]:
            self.assertEqual(recipe["name"]["fa"], recipe["name"]["en"])


class TestGearData(unittest.TestCase):
    def setUp(self):
        self.data = load(GEAR)

    def test_115_gear(self):
        gear = self.data["gear"]
        self.assertEqual(len(gear), 115)
        self.assertEqual(len({g["thgl_id"] for g in gear}), 115)
        self.assertEqual(len({g["slug"] for g in gear}), 115)

    def test_slot_counts(self):
        counts = {}
        for item in self.data["gear"]:
            counts[item["slot"]] = counts.get(item["slot"], 0) + 1
        self.assertEqual(counts, GEAR_SLOTS)

    def test_gear_field_pattern(self):
        """Field pattern confirmed on a second sample per slot
        (vest, backpack, chest rig — survey §7 open item):
        helmets/vests carry protection level, durability and
        protected parts; rigs/backpacks do not, and carry a slot
        count parsed from their description instead. Genuine th.gl
        exceptions (pinned in test_thgl_oddities below): the
        placeholder 'Not Included' helmet has no protection fields;
        'Not Deployed' and 'PvE-AI - RPG Backpack' have no slot
        count; 30 items (operation/event/AI items) list no source;
        4 helmets list no Reference Price."""
        no_price = set()
        no_source = 0
        for item in self.data["gear"]:
            self.assertIn(item["rarity"], RARITIES, item["slug"])
            self.assertGreater(item["weight_kg"], 0, item["slug"])
            self.assertRegex(item["size"], r"^\d+×\d+$", item["slug"])
            self.assertTrue(item["name"]["fa"], item["slug"])
            if item["reference_price"] is None:
                no_price.add(item["name"]["en"])
            else:
                self.assertGreater(item["reference_price"], 0, item["slug"])
            if not item["source"]:
                no_source += 1
            else:
                for src in item["source"]:
                    self.assertTrue(src, item["slug"])
            if item["slot"] in ("helmet", "vest"):
                if item["name"]["en"] == "Not Included":
                    self.assertNotIn("protection_level", item, item["slug"])
                else:
                    self.assertIn("protection_level", item, item["slug"])
                    self.assertIn("durability", item, item["slug"])
                    self.assertIn("protected_parts", item, item["slug"])
                    self.assertGreaterEqual(item["protection_level"], 1)
                    self.assertGreater(item["durability"], 0)
                self.assertNotIn("slots", item, item["slug"])
            else:
                self.assertNotIn("protection_level", item, item["slug"])
                self.assertNotIn("durability", item, item["slug"])
                self.assertNotIn("protected_parts", item, item["slug"])
                if item["name"]["en"] in ("Not Deployed",
                                           "PvE-AI - RPG Backpack"):
                    self.assertNotIn("slots", item, item["slug"])
                else:
                    self.assertIn("slots", item, item["slug"])
                    self.assertIn(item["slots_kind"], ("storage", "quick_use"))
                    self.assertGreater(item["slots"], 0)
        self.assertEqual(no_price, {"Lucky Helmet", "MC NV Helmet",
                                    "MC201 NV Helmet",
                                    "DICH NV Training Helmet"})
        self.assertEqual(no_source, 30)

    def test_thgl_oddities(self):
        """The three placeholder entries are real th.gl database rows
        with genuinely missing fields — not parse bugs. Pin them."""
        by_name = {g["name"]["en"]: g for g in self.data["gear"]}
        not_included = by_name["Not Included"]
        self.assertEqual(not_included["rarity"], "red")
        self.assertEqual(not_included["slot"], "helmet")
        self.assertEqual(not_included["reference_price"], 223011)
        self.assertEqual(not_included["source"], [])
        not_deployed = by_name["Not Deployed"]
        self.assertEqual(not_deployed["slot"], "backpack")
        self.assertEqual(not_deployed["description"]["en"], "")
        self.assertEqual(not_deployed["source"], [])
        rpg = by_name["PvE-AI - RPG Backpack"]
        self.assertEqual(rpg["slot"], "backpack")
        self.assertEqual(rpg["source"], [])

    def test_sample_steel_helmet(self):
        item = next(g for g in self.data["gear"]
                    if g["thgl_id"] == "item_11010001001")
        self.assertEqual(item["name"]["en"], "Steel Helmet")
        self.assertEqual(item["name"]["fa"], "کلاه فولادی")
        self.assertEqual(item["rarity"], "white")
        self.assertEqual(item["slot"], "helmet")
        self.assertEqual(item["weight_kg"], 1.01)
        self.assertEqual(item["size"], "2×2")
        self.assertEqual(item["reference_price"], 1481)
        self.assertEqual(item["protection_level"], 1)
        self.assertEqual(item["durability"], 10)
        self.assertEqual(item["protected_parts"], "Head")

    def test_sample_sports_backpack(self):
        item = next(g for g in self.data["gear"]
                    if g["thgl_id"] == "item_11080001002")
        self.assertEqual(item["name"]["en"], "Sports Backpack")
        self.assertEqual(item["slot"], "backpack")
        self.assertEqual(item["slots"], 8)
        self.assertEqual(item["slots_kind"], "storage")
        self.assertNotIn("protection_level", item)

    def test_sample_ht_vest(self):
        item = next(g for g in self.data["gear"]
                    if g["thgl_id"] == "item_11050002002")
        self.assertEqual(item["name"]["en"], "HT Tactical Vest")
        self.assertEqual(item["slot"], "vest")
        self.assertEqual(item["protection_level"], 2)
        self.assertEqual(item["durability"], 35)
        self.assertEqual(item["protected_parts"], "Chest")

    def test_persian_names_present(self):
        # All but the three placeholder items carry a Persian name.
        kept_english = {"Not Included", "Not Deployed",
                        "PvE-AI - RPG Backpack"}
        for item in self.data["gear"]:
            if item["name"]["en"] in kept_english:
                self.assertEqual(item["name"]["fa"], item["name"]["en"])
            else:
                self.assertNotEqual(item["name"]["fa"], item["name"]["en"],
                                    item["slug"])


class TestConsumablesData(unittest.TestCase):
    def setUp(self):
        self.data = load(CONSUMABLES)

    def test_38_consumables(self):
        cons = self.data["consumables"]
        self.assertEqual(len(cons), 38)
        self.assertEqual(len({c["thgl_id"] for c in cons}), 38)
        self.assertEqual(len({c["slug"] for c in cons}), 38)

    def test_type_counts(self):
        counts = {}
        for item in self.data["consumables"]:
            counts[item["type"]] = counts.get(item["type"], 0) + 1
        self.assertEqual(counts, CONS_TYPES)

    def test_consumables_field_pattern(self):
        """Field pattern confirmed on a second sample (repair kit):
        same fields as meds — rarity, type, description, weight,
        size, Reference Price, source. No protection fields.
        8 consumables (experimental/Haavk items) list no source
        on th.gl — an empty source array is the honest value."""
        no_source = 0
        for item in self.data["consumables"]:
            self.assertIn(item["rarity"], RARITIES, item["slug"])
            self.assertIn(item["type"], ("meds", "repair"), item["slug"])
            self.assertGreater(item["weight_kg"], 0, item["slug"])
            self.assertRegex(item["size"], r"^\d+×\d+$", item["slug"])
            self.assertGreater(item["reference_price"], 0, item["slug"])
            self.assertNotIn("protection_level", item, item["slug"])
            if not item["source"]:
                no_source += 1
            else:
                for src in item["source"]:
                    self.assertTrue(src, item["slug"])
        self.assertEqual(no_source, 8)

    def test_sample_basic_injector(self):
        item = next(c for c in self.data["consumables"]
                    if c["thgl_id"] == "item_14020000001")
        self.assertEqual(item["name"]["en"], "Basic Injector")
        self.assertEqual(item["name"]["fa"], "تزریق‌کننده ساده")
        self.assertEqual(item["rarity"], "white")
        self.assertEqual(item["type"], "meds")
        self.assertEqual(item["weight_kg"], 0.1)
        self.assertEqual(item["size"], "1×1")
        self.assertEqual(item["reference_price"], 1513)

    def test_sample_diy_repair_kit(self):
        item = next(c for c in self.data["consumables"]
                    if c["thgl_id"] == "item_14060000007")
        self.assertEqual(item["name"]["en"], "DIY Helmet Repair Kit")
        self.assertEqual(item["rarity"], "blue")
        self.assertEqual(item["type"], "repair")
        self.assertEqual(item["reference_price"], 14067)

    def test_persian_names_present(self):
        for item in self.data["consumables"]:
            self.assertNotEqual(item["name"]["fa"], item["name"]["en"],
                                item["slug"])


class TestI18n(unittest.TestCase):
    def test_key_file_identical_sets(self):
        self.assertTrue(I18N_FILE.exists(), I18N_FILE)
        keys = load(I18N_FILE)
        self.assertEqual(set(keys["en"]), set(keys["fa"]))
        self.assertTrue(all(keys["en"].values()))
        self.assertTrue(all(keys["fa"].values()))

    def test_every_js_key_is_defined(self):
        """Every DFT.t() key in the three new JS files must exist
        either in the new key file or in the site's existing i18n."""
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
        for js in ("crafting.js", "gear.js", "consumables.js"):
            text = (ROOT / "web" / "assets" / "js" / js).read_text(encoding="utf-8")
            used = set(re.findall(r'DFT\.t\("([^"]+)"', text))
            # stateBox("kind", "title_key", "body_key") passes keys
            # without calling DFT.t() directly — cover those too.
            for m in re.finditer(r'stateBox\("[^"]+", "([^"]+)"(?:, "([^"]+)")?', text):
                used.update(g for g in m.groups() if g)
            dynamic_ok = set()
            for key in used:
                if key in defined:
                    continue
                if key == "gear.rarity.":
                    dynamic_ok.add(key)
                    for rarity in RARITIES:
                        self.assertIn("gear.rarity." + rarity, keys["en"])
                elif key == "gear.slot.":
                    dynamic_ok.add(key)
                    for slot in GEAR_SLOTS:
                        self.assertIn("gear.slot." + slot, keys["en"])
                elif key == "consumables.type.":
                    dynamic_ok.add(key)
                    for ctype in CONS_TYPES:
                        self.assertIn("consumables.type." + ctype, keys["en"])
            missing = used - defined - dynamic_ok
            self.assertEqual(missing, set(), js)


class TestPages(unittest.TestCase):
    def test_drawer_copied_verbatim(self):
        weapons = (ROOT / "web" / "weapons.html").read_text(encoding="utf-8")
        drawer = weapons[weapons.index('<div class="drawer-backdrop"'):
                         weapons.index("\n<main id=\"main\">")]
        # The only allowed difference is aria-current="page": each page
        # marks its own link as current, so it is stripped before
        # comparing. (Nav links are now added centrally, so the drawer
        # does contain these pages — that is expected.)
        drawer = drawer.replace(' aria-current="page"', "")
        for page in ("crafting.html", "gear.html", "consumables.html"):
            text = (ROOT / "web" / page).read_text(encoding="utf-8")
            text = text.replace(' aria-current="page"', "")
            self.assertIn(drawer, text, page)

    def test_no_inner_html_or_external_urls_in_js(self):
        for js in ("crafting.js", "gear.js", "consumables.js"):
            text = (ROOT / "web" / "assets" / "js" / js).read_text(encoding="utf-8")
            self.assertNotIn("innerHTML", text, js)
            self.assertNotRegex(text, r"https?://", js)

    def test_pages_reference_their_scripts(self):
        for page, js in (("crafting.html", "crafting.js"),
                         ("gear.html", "gear.js"),
                         ("consumables.html", "consumables.js")):
            text = (ROOT / "web" / page).read_text(encoding="utf-8")
            self.assertIn('src="assets/js/%s"' % js, text)
            self.assertIn('src="assets/js/app.js"', text)
            self.assertIn("Content-Security-Policy", text)

    def test_crafting_calculator_link_is_in_html_not_js(self):
        text = (ROOT / "web" / "crafting.html").read_text(encoding="utf-8")
        self.assertIn("https://deltaforce.th.gl/crafting", text)


if __name__ == "__main__":
    unittest.main()
