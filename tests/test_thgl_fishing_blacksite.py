#!/usr/bin/env python3
"""Delta Force Tracker — th.gl fishing + Black Site tests.

Run from the repo root:

  python3 -m unittest tests.test_thgl_fishing_blacksite -v

Covers: both new data files against their schemas (via the stdlib
tests/validate.py CLI), counts (27 fish / 11 facilities), the
per-level upgrade field pattern (requires always present, effects
optional, exactly one Tekniq Alloy row per level), the survey
correction (Central Command HQ Lv1 to Lv2 costs 3,000 Tekniq Alloy —
93,000 is the Lv1 to Lv6 total, not the first step), the i18n key
file (identical en/fa sets, every key the new JS uses is defined),
and the new pages (drawer nav copied verbatim from weapons.html, no
innerHTML and no external URLs in the new JS).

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
I18N_FILE = ROOT.parent.parent / "thgl-additions" / "i18n-fishing-blacksite.json"

FISHING = ROOT / "data" / "fishing.json"
BLACKSITE = ROOT / "data" / "blacksite.json"
FISHING_SCHEMA = ROOT / "schemas" / "fishing.schema.json"
BLACKSITE_SCHEMA = ROOT / "schemas" / "blacksite.schema.json"

RARITIES = {"white", "green", "blue", "purple", "gold", "red"}
FISHING_MAPS = {"zero-dam", "layali-grove", "az3"}
ROD_NAMES = {
    "Fiberglass Lure Rod", "Metal Lure Rod", "High-Carbon Lure Rod",
    "Intermediate Float Rod", "Grandmaster Bamboo Rod",
}
TAG_KINDS = {"large_certificate", "small_certificate",
             "leaderboard_medal", "expert_medal"}


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


class TestSchemas(unittest.TestCase):
    def test_fishing_validates(self):
        r = subprocess.run(
            [sys.executable, "tests/validate.py",
             str(FISHING_SCHEMA), str(FISHING)],
            cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_blacksite_validates(self):
        r = subprocess.run(
            [sys.executable, "tests/validate.py",
             str(BLACKSITE_SCHEMA), str(BLACKSITE)],
            cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class TestFishingData(unittest.TestCase):
    def setUp(self):
        self.data = load(FISHING)

    def test_envelope(self):
        self.assertEqual(self.data["schema_version"], 1)
        self.assertEqual(self.data["status"], "verified")
        self.assertTrue(self.data["sources"])
        for src in self.data["sources"]:
            self.assertIn("id", src)
            self.assertIn("fetched_at", src)
            self.assertEqual(src["status"], "ok")
            self.assertTrue(src["url"].startswith("https://deltaforce.th.gl/"))

    def test_27_fish(self):
        fish = self.data["fish"]
        self.assertEqual(len(fish), 27)
        ids = [f["thgl_id"] for f in fish]
        self.assertEqual(ids, ["fish_%d" % n for n in range(5001, 5028)])
        self.assertEqual(len({f["slug"] for f in fish}), 27)

    def test_tiers(self):
        total = 0
        for fish in self.data["fish"]:
            self.assertTrue(1 <= len(fish["tiers"]) <= 3, fish["slug"])
            for tier in fish["tiers"]:
                self.assertIn(tier["rarity"], RARITIES)
                self.assertGreater(tier["weight_kg"], 0)
                self.assertRegex(tier["size"], r"^\d+×\d+$")
                total += 1
        # 59 tier rows across the 27 fish (as transcribed 2026-12-10).
        self.assertEqual(total, 59)
        # Tilapia is the survey's worked example: White 1 / Green 3 / Blue 7.
        tilapia = next(f for f in self.data["fish"] if f["slug"] == "tilapia")
        self.assertEqual(
            [(t["rarity"], t["weight_kg"]) for t in tilapia["tiers"]],
            [("white", 1), ("green", 3), ("blue", 7)])

    def test_distribution_only_three_maps(self):
        total = 0
        for fish in self.data["fish"]:
            self.assertTrue(fish["distribution"], fish["slug"])
            for spot in fish["distribution"]:
                self.assertIn(spot["map"], FISHING_MAPS)
                self.assertTrue(spot["spot"]["en"])
                self.assertTrue(spot["spot"]["fa"])
                total += 1
        self.assertEqual(total, 101)

    def test_bait_rods_tags_ecology(self):
        total_eco = 0
        for fish in self.data["fish"]:
            self.assertTrue(fish["bait"], fish["slug"])
            self.assertTrue(fish["rods"], fish["slug"])
            for group in fish["rods"]:
                self.assertIn(group["type"], ("lure", "float"))
                for rod in group["rods"]:
                    self.assertIn(rod, ROD_NAMES)
            for tag in fish["special_tags"]:
                self.assertIn(tag["tag"], TAG_KINDS)
                self.assertTrue(tag["condition"])
            self.assertTrue(fish["ecology"], fish["slug"])
            total_eco += len(fish["ecology"])
            for record in fish["ecology"]:
                self.assertTrue(record["title"])
                self.assertTrue(record["text"])
                self.assertTrue(record["task"])
        self.assertEqual(total_eco, 97)

    def test_persian_names_present(self):
        for fish in self.data["fish"]:
            self.assertTrue(fish["name"]["fa"], fish["slug"])
            self.assertTrue(fish["description"]["fa"], fish["slug"])
            self.assertNotEqual(fish["name"]["fa"], fish["name"]["en"])


class TestBlacksiteData(unittest.TestCase):
    def setUp(self):
        self.data = load(BLACKSITE)

    def test_envelope(self):
        self.assertEqual(self.data["schema_version"], 1)
        self.assertEqual(self.data["status"], "verified")
        self.assertEqual(len(self.data["sources"]), 2)
        for src in self.data["sources"]:
            self.assertEqual(src["status"], "ok")
            self.assertTrue(src["url"].startswith("https://deltaforce.th.gl/"))

    def test_11_facilities(self):
        facs = self.data["facilities"]
        self.assertEqual(len(facs), 11)
        ids = [f["thgl_id"] for f in facs]
        self.assertEqual(ids, ["bs_1001", "bs_1002", "bs_1004", "bs_1005",
                               "bs_1006", "bs_1007", "bs_1010", "bs_1011",
                               "bs_1020", "bs_1021", "bs_1022"])
        self.assertEqual(len({f["slug"] for f in facs}), 11)

    def test_level_pattern(self):
        """Per-level field pattern, confirmed on all 11 facilities:
        requires always present, effects optional (production-only
        facilities have none), levels run 2..max_level in order."""
        total_levels = 0
        total_materials = 0
        total_effects = 0
        for fac in self.data["facilities"]:
            self.assertEqual(fac["max_level"], len(fac["levels"]) + 1)
            for i, level in enumerate(fac["levels"]):
                self.assertEqual(level["to_level"], i + 2)
                self.assertTrue(level["requires"])
                self.assertTrue(level["materials"])
                # Exactly one Tekniq Alloy row per level.
                alloy = [m for m in level["materials"]
                         if m["id"] == "tekniq_alloy"]
                self.assertEqual(len(alloy), 1, fac["slug"])
                self.assertIsNone(alloy[0]["guide_price"])
                for mat in level["materials"]:
                    self.assertGreater(mat["count"], 0)
                    if mat["id"] != "tekniq_alloy":
                        self.assertIsInstance(mat["guide_price"], int)
                        self.assertGreater(mat["guide_price"], 0)
                    self.assertTrue(mat["name"])
                for eff in level["effects"]:
                    self.assertTrue(eff["effect"]["en"])
                    self.assertTrue(eff["effect"]["fa"])
                    self.assertIn("→", eff["change"])
                total_levels += 1
                total_materials += len(level["materials"])
                total_effects += len(level["effects"])
        self.assertEqual(total_levels, 48)
        self.assertEqual(total_materials, 207)
        self.assertEqual(total_effects, 65)

    def test_production_facilities_have_no_effects(self):
        """Cyber Warfare Division, Armor Bench, Pharmacy and Workbench
        only unlock production — their levels genuinely have no stat
        effects, and that must stay empty, not be filled in."""
        for slug in ("cyber-warfare-division", "armor-bench",
                     "pharmacy", "workbench"):
            fac = next(f for f in self.data["facilities"]
                       if f["slug"] == slug)
            for level in fac["levels"]:
                self.assertEqual(level["effects"], [], slug)

    def test_survey_correction_tekniq(self):
        """The survey read the planner's default Lv1→Lv6 view as the
        Lv1→2 cost (93,000). The per-step data says Lv1→2 is 3,000
        and 93,000 is the Lv1→Lv6 total — pin both here."""
        hq = next(f for f in self.data["facilities"]
                  if f["slug"] == "central-command-hq")
        step1 = hq["levels"][0]
        alloy = next(m for m in step1["materials"]
                     if m["id"] == "tekniq_alloy")
        self.assertEqual(alloy["count"], 3000)
        total = sum(next(m["count"] for m in level["materials"]
                         if m["id"] == "tekniq_alloy")
                    for level in hq["levels"])
        self.assertEqual(total, 93000)
        # Per-level effects, not cumulative: Lv1→2 is +1% EXP, +2 slots.
        self.assertEqual(
            [(e["effect"]["en"], e["change"]) for e in step1["effects"]],
            [("Operations EXP", "0 → +1%"),
             ("Auction House Listing Slots", "0 → +2")])

    def test_persian_names_present(self):
        for fac in self.data["facilities"]:
            self.assertTrue(fac["name"]["fa"], fac["slug"])
            self.assertTrue(fac["description"]["fa"], fac["slug"])


class TestI18n(unittest.TestCase):
    def test_key_file_identical_sets(self):
        self.assertTrue(I18N_FILE.exists(), I18N_FILE)
        keys = load(I18N_FILE)
        self.assertEqual(set(keys["en"]), set(keys["fa"]))
        self.assertTrue(all(keys["en"].values()))
        self.assertTrue(all(keys["fa"].values()))

    def test_every_js_key_is_defined(self):
        """Every DFT.t() key in the two new JS files must exist either
        in the new key file or in the site's existing i18n."""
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
        for js in ("fishing.js", "blacksite.js"):
            text = (ROOT / "web" / "assets" / "js" / js).read_text(encoding="utf-8")
            used = set(re.findall(r'DFT\.t\("([^"]+)"', text))
            # Dynamic keys: fishing.rarity.<tier>, fishing.tag.<tag>,
            # fishing.rod_type.<type>, maps.<map> — check the prefixes.
            dynamic_ok = set()
            for key in used:
                if key in defined:
                    continue
                if key == "maps.":
                    # Concatenation prefix in fishing.js ("maps." +
                    # MAP_KEY[value]); the real keys are checked below.
                    dynamic_ok.add(key)
                    for map_key in ("maps.zero_dam", "maps.layali", "maps.az3"):
                        self.assertIn(map_key, flat(existing["maps"], "maps."))
                elif key == "fishing.rarity.":
                    dynamic_ok.add(key)
                    for rarity in RARITIES:
                        self.assertIn("fishing.rarity." + rarity, keys["en"])
                elif key == "fishing.tag.":
                    dynamic_ok.add(key)
                    for tag in TAG_KINDS:
                        self.assertIn("fishing.tag." + tag, keys["en"])
                elif key == "fishing.rod_type.":
                    dynamic_ok.add(key)
                    for rod_type in ("lure", "float"):
                        self.assertIn("fishing.rod_type." + rod_type, keys["en"])
                elif key.startswith("maps."):
                    dynamic_ok.add(key)
                    self.assertIn(key, flat(existing["maps"], "maps."))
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
        for page in ("fishing.html", "blacksite.html"):
            text = (ROOT / "web" / page).read_text(encoding="utf-8")
            text = text.replace(' aria-current="page"', "")
            self.assertIn(drawer, text, page)

    def test_no_inner_html_or_external_urls_in_js(self):
        for js in ("fishing.js", "blacksite.js"):
            text = (ROOT / "web" / "assets" / "js" / js).read_text(encoding="utf-8")
            self.assertNotIn("innerHTML", text, js)
            self.assertNotRegex(text, r"https?://", js)

    def test_pages_reference_their_scripts(self):
        for page, js in (("fishing.html", "fishing.js"),
                         ("blacksite.html", "blacksite.js")):
            text = (ROOT / "web" / page).read_text(encoding="utf-8")
            self.assertIn('src="assets/js/%s"' % js, text)
            self.assertIn('src="assets/js/app.js"', text)
            self.assertIn("Content-Security-Policy", text)

    def test_blacksite_planner_link_is_in_html_not_js(self):
        text = (ROOT / "web" / "blacksite.html").read_text(encoding="utf-8")
        self.assertIn("https://deltaforce.th.gl/upgrade-calculator", text)


if __name__ == "__main__":
    unittest.main()
