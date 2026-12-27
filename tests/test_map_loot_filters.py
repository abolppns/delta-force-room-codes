"""Map loot-filter fix (Spider's screenshots, 2026-12-27).

Every loot category chip read "(0)" while "key locations" held
everything. Root cause: chip counts were the valuable-only subset,
and the valuable set contained only location types, so all loot
groups counted zero even on maps with hundreds of loot markers.
Four maps additionally have no loot-container markers in the
source data at all; the page must say so instead of implying the
categories exist but are empty.
"""
import collections
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
SLUGS = ["zero-dam", "layali-grove", "space-city",
         "tide-prison", "brakkesh", "az3"]
LOOT_GROUPS = ["loot_secure", "loot_tech", "loot_military",
               "loot_medical", "loot_tools", "loot_bags"]


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def load_map(slug):
    return json.loads(read(f"data/maps/{slug}.json"))


class MapLootFilters(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = read("web/assets/js/map-engine.js")
        cls.maps = {slug: load_map(slug) for slug in SLUGS}

    def test_chip_counts_are_real_group_sizes(self):
        # groupCount must not filter by the valuable subset.
        body = self.engine.split("function groupCount", 1)[1]
        body = body.split("function groupValuableCount", 1)[0]
        self.assertNotIn("VALUABLE", body)
        self.assertIn("r[3] === group", body)

    def test_tapping_hidden_loot_category_reveals_it(self):
        self.assertIn("groupValuableCount(currentFloor, g) === 0",
                      self.engine)
        self.assertIn("valuableOnly = false;\n          applyValuable();",
                      self.engine)

    def test_valuable_includes_safes_and_premium_containers(self):
        for slug, data in self.maps.items():
            for t in ("c_safe", "c_small_safe", "c_hidden_stash",
                      "c_premium_suitcase", "c_premium_storage_box",
                      "c_large_weapon_crate"):
                self.assertIn(t, data["valuable"], f"{slug} {t}")
        build = read("scripts/build_map_data.py")
        self.assertIn('"c_safe", "c_small_safe", "c_hidden_stash"', build)

    def test_loot_groups_nonempty_where_source_has_loot(self):
        for slug in ("zero-dam", "space-city"):
            counts = collections.Counter(
                m[3] for m in self.maps[slug]["markers"]
                if m[4] == "ground")
            for group in LOOT_GROUPS:
                self.assertGreater(counts[group], 0, f"{slug} {group}")
            valuable = set(self.maps[slug]["valuable"])
            vcounts = collections.Counter(
                m[3] for m in self.maps[slug]["markers"]
                if m[4] == "ground" and m[0] in valuable)
            self.assertGreater(vcounts["loot_secure"], 0, slug)
            self.assertGreater(vcounts["loot_military"], 0, slug)

    def test_maps_without_loot_markers_say_so(self):
        for slug in ("layali-grove", "tide-prison",
                     "brakkesh", "az3"):
            groups = {m[3] for m in self.maps[slug]["markers"]}
            self.assertFalse(
                any(g.startswith("loot_") for g in groups), slug)
        self.assertIn("map.no_loot_markers", self.engine)
        self.assertIn("map-loot-note", self.engine)
        for lang in ("fa", "en"):
            data = json.loads(read(f"web/i18n/{lang}.json"))
            self.assertTrue(data["map"]["no_loot_markers"], lang)


if __name__ == "__main__":
    unittest.main()
