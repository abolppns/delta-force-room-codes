#!/usr/bin/env python3
"""Delta Force Tracker — Phase 2 part B compare/favorites/import.

Builds: two-build compare (differences highlighted only where both
sides have data), favorites (star + localStorage + filter), share
code copy and importing a pasted code as a personal, unverified
build. Weapons: two-weapon compare over data/weapon-stats.json,
better-value highlight only where the direction is unambiguous,
missing stats shown as unknown, never invented.

The pure logic in builds.js / weapons.js is exercised for real under
node against the shipped data; expected values are computed
independently in Python from the same data.

Run from the staging root:

  python3 -m unittest tests.test_compare -v
"""

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"

NODE_SCRIPT = r"""
const fs = require("fs");
const path = require("path");
const root = process.argv[1];
const B = require(path.join(root, "web/assets/js/builds.js"));
const W = require(path.join(root, "web/assets/js/weapons.js"));
const feed = JSON.parse(fs.readFileSync(
  path.join(root, "data/weapons-feed.json"), "utf-8"));
const stats = JSON.parse(fs.readFileSync(
  path.join(root, "data/weapon-stats.json"), "utf-8"));
const builds = feed.top_builds, weapons = feed.weapons;
const bySlug = {};
stats.weapons.forEach((w) => { bySlug[w.slug] = w; });
const ak12 = bySlug["ak-12"], akm = bySlug["akm"], teng = bySlug["tenglong"];
const fav = [builds[0].code, builds[2].code];
console.log(JSON.stringify({
  fav_only: B.filterBuilds(builds,
    { favoritesOnly: true, favorites: fav }, weapons).length,
  fav_off: B.filterBuilds(builds,
    { favoritesOnly: false, favorites: fav }, weapons).length,
  parse_bare: B.parseShareCode(builds[0].code),
  parse_in_message: B.parseShareCode(
    "try this one: " + builds[0].code + " gg"),
  parse_opaque: B.parseShareCode("ABC123XYZ9"),
  parse_garbage: B.parseShareCode("hello world this is not a code"),
  parse_empty: B.parseShareCode("  "),
  personal_known: B.personalBuild(
    { name: "mine", code: builds[0].code, added_at: "2026-12-13" },
    weapons),
  personal_short_name: B.personalBuild(
    { name: "mine", code: "RM277-Warfare-6KGSLLS05VS836I7GOOM4" },
    weapons),
  personal_opaque: B.personalBuild(
    { name: "mine", code: "ABC123XYZ9" }, weapons),
  toggle_on: B.toggleInList([], "x"),
  toggle_off: B.toggleInList(["x", "y"], "x"),
  compare_third_replaces_oldest: B.toggleCompare(["a", "b"], "c"),
  compare_toggle_off: B.toggleCompare(["a", "b"], "a"),
  diff_both_known: B.differingFields(
    { weapon: "A", tag: "Budget", date: "2026-12-10" },
    { weapon: "B", tag: "", date: "2026-12-10" },
    ["weapon", "tag", "date"]),
  rows: W.COMPARE_ROWS.map((r) => r[0]),
  directions: Object.fromEntries(
    W.COMPARE_ROWS.map((r) => [r[0], r[2]])),
  better_damage: W.betterSide(ak12, akm, "damage", "high"),
  better_weight: W.betterSide(ak12, akm, "weight_kg", "low"),
  better_capacity_tie: W.betterSide(ak12, akm, "capacity", "high"),
  better_fire_rate_ambiguous: W.betterSide(
    ak12, akm, "fire_rate_rpm", null),
  better_missing: W.betterSide(ak12, teng, "damage", "high"),
  value_missing: W.statValue(teng, "damage"),
  value_modes: W.statValue(ak12, "firing_modes"),
  value_modes_missing: W.statValue(teng, "firing_modes"),
}));
"""


def load(rel):
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))


class TestCompareLogic(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        proc = subprocess.run(
            ["node", "-e", NODE_SCRIPT, str(ROOT)],
            capture_output=True, text=True, timeout=60)
        if proc.returncode != 0:
            raise AssertionError("node failed: " + proc.stderr)
        cls.out = json.loads(proc.stdout)
        cls.feed = load("data/weapons-feed.json")
        cls.stats = {w["slug"]: w
                     for w in load("data/weapon-stats.json")["weapons"]}

    def test_favorites_filter(self):
        self.assertEqual(self.out["fav_only"], 2)
        self.assertEqual(self.out["fav_off"],
                         len(self.feed["top_builds"]))

    def test_parse_share_code(self):
        first = self.feed["top_builds"][0]
        self.assertEqual(self.out["parse_bare"], {
            "code": first["code"], "weapon": first["weapon"],
            "mode": first["mode"]})
        self.assertEqual(self.out["parse_in_message"]["code"],
                         first["code"])
        self.assertEqual(self.out["parse_opaque"], {
            "code": "ABC123XYZ9", "weapon": "", "mode": ""})
        self.assertIsNone(self.out["parse_garbage"])
        self.assertIsNone(self.out["parse_empty"])

    def test_personal_build_never_invents(self):
        known = self.out["personal_known"]
        self.assertTrue(known["personal"])
        self.assertEqual(known["source"], "personal")
        self.assertEqual(known["tag"], "")
        self.assertEqual(known["parts"], [])
        catalogue = {w["name"]: w["slug"] for w in self.feed["weapons"]}
        self.assertEqual(known["slug"],
                         catalogue[self.feed["top_builds"][0]["weapon"]])
        # "RM277" in the code matches the catalogue's longer name.
        self.assertEqual(self.out["personal_short_name"]["slug"], "rm277")
        self.assertEqual(self.out["personal_short_name"]["mode"],
                         "warfare")
        opaque = self.out["personal_opaque"]
        self.assertEqual(opaque["slug"], "")
        self.assertEqual(opaque["mode"], "")
        self.assertEqual(opaque["weapon"], "mine")

    def test_toggle_helpers(self):
        self.assertEqual(self.out["toggle_on"], ["x"])
        self.assertEqual(self.out["toggle_off"], ["y"])
        self.assertEqual(self.out["compare_third_replaces_oldest"],
                         ["b", "c"])
        self.assertEqual(self.out["compare_toggle_off"], ["b"])

    def test_diff_only_where_both_known(self):
        # tag differs but one side is missing: not a highlighted diff.
        self.assertEqual(self.out["diff_both_known"], ["weapon"])

    def test_weapon_compare_rows_come_from_stats_data(self):
        fields = set()
        for w in self.stats.values():
            fields.update(w)
        for field in self.out["rows"]:
            self.assertIn(field, fields, field)

    def test_better_only_where_unambiguous(self):
        d = self.out["directions"]
        self.assertEqual(d["damage"], "high")
        self.assertEqual(d["armor_damage"], "high")
        self.assertEqual(d["capacity"], "high")
        self.assertEqual(d["weight_kg"], "low")
        for ambiguous in ("fire_rate_rpm", "reference_price", "ammo",
                          "firing_modes", "size", "class", "source"):
            self.assertIsNone(d[ambiguous], ambiguous)
        ak12, akm = self.stats["ak-12"], self.stats["akm"]
        self.assertEqual(self.out["better_damage"],
                         0 if ak12["damage"] > akm["damage"] else 1)
        self.assertEqual(self.out["better_weight"],
                         0 if ak12["weight_kg"] < akm["weight_kg"] else 1)
        self.assertEqual(ak12["capacity"], akm["capacity"])
        self.assertEqual(self.out["better_capacity_tie"], -1)
        self.assertEqual(self.out["better_fire_rate_ambiguous"], -1)

    def test_missing_stats_are_unknown_not_invented(self):
        self.assertFalse(self.stats["tenglong"]["stats_available"])
        self.assertIsNone(self.out["value_missing"])
        self.assertIsNone(self.out["value_modes_missing"])
        self.assertEqual(self.out["better_missing"], -1)
        self.assertEqual(self.out["value_modes"],
                         " · ".join(self.stats["ak-12"]["firing_modes"]))


class TestCompareUi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.builds_js = (WEB / "assets/js/builds.js").read_text(
            encoding="utf-8")
        cls.weapons_js = (WEB / "assets/js/weapons.js").read_text(
            encoding="utf-8")
        cls.builds_html = (WEB / "builds.html").read_text(
            encoding="utf-8")
        cls.weapons_html = (WEB / "weapons.html").read_text(
            encoding="utf-8")
        cls.i18n = {lang: json.loads(
            (WEB / "i18n" / f"{lang}.json").read_text(encoding="utf-8"))
            for lang in ("en", "fa")}

    def test_builds_wiring(self):
        for needle in ('id="compare-panel"', 'id="fav-filter"',
                       'id="import-name"', 'id="import-code"',
                       'id="import-add"'):
            self.assertIn(needle, self.builds_html, needle)
        for needle in ("dft-build-favorites", "dft-personal-builds",
                       "builds.personal_badge", "builds.share_build",
                       "builds.delete_personal", "compare-diff",
                       "builds.favorites_filter"):
            self.assertIn(needle, self.builds_js + self.builds_html,
                          needle)
        # The stale snapshot warning stays exactly as it was.
        self.assertIn("builds.stale_warning", self.builds_js)
        self.assertIn("banner-warning", self.builds_js)

    def test_weapons_wiring(self):
        self.assertIn('id="compare-panel"', self.weapons_html)
        for needle in ("weapons.compare_title", "weapons.unknown",
                       "compare-better", "weapons.compare_better_note"):
            self.assertIn(needle, self.weapons_js, needle)

    def test_i18n_parity_and_persian_first(self):
        for section in ("builds", "weapons"):
            en = self.i18n["en"][section]
            fa = self.i18n["fa"][section]
            self.assertEqual(sorted(en), sorted(fa), section)
        self.assertEqual(self.i18n["fa"]["builds"]["unknown"], "نامشخص")
        self.assertEqual(self.i18n["fa"]["weapons"]["unknown"], "نامشخص")
        for key in ("compare_title", "compare_hint", "import_title",
                    "import_hint", "personal_badge", "share_build",
                    "favorites_filter", "delete_personal"):
            value = self.i18n["fa"]["builds"][key]
            self.assertTrue("؀" <= value[0] <= "ۿ", (key, value))
        for key in ("compare_title", "compare_hint",
                    "compare_better_note"):
            value = self.i18n["fa"]["weapons"][key]
            self.assertTrue("؀" <= value[0] <= "ۿ", (key, value))


if __name__ == "__main__":
    unittest.main()
