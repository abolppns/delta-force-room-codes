#!/usr/bin/env python3
"""Delta Force Tracker — th.gl additions tests (items 3-5: weapon stats,
ammo chart, Emergency Access Card).

Run from the repo root:

  python3 -m unittest tests.test_thgl_weapons -v

Checks, all against the files on disk (no network):
  - data/weapon-stats.json validates against its schema; 70 weapons in
    catalogue order, 69 with stats, Tenglong without (no th.gl page);
    every weapons-feed slug is present exactly once; the 5
    non-player-usable th.gl entries are absent.
  - data/ammo-chart.json validates against its schema; 124 rounds;
    penetration 0-7; per-level outcome/pct consistency
    (full -> 100, partial -> 80, none -> null).
  - data/keycards.json validates against its schema; 100 cards; the
    Emergency Access Card has map null, uses null, guide price 8,888,
    and its local image exists as a 96x96 WebP.
  - the new i18n keys file has identical en/fa key sets.
  - web/assets/js/weapons.js and web/assets/js/ammo-chart.js pass
    node --check and use no innerHTML or external URLs.
"""

import importlib.util
import json
import struct
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TESTS = ROOT / "tests"


def _load_validate():
    spec = importlib.util.spec_from_file_location(
        "thgl_validate", TESTS / "validate.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


VALIDATE = _load_validate()

EXCLUDED_NAMES = {
    "M135 Minigun",
    "RAID Machine Gun 02",
    "M3 General Machine Gun",
    "CS/LR5 (Boss Weapon)",
    "Laser Indicator",
}


def _load(name):
    return json.loads((ROOT / "data" / name).read_text(encoding="utf-8"))


def _schema(name):
    return json.loads((ROOT / "schemas" / name).read_text(encoding="utf-8"))


def _webp_size(path):
    data = path.read_bytes()
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return None
    if data[12:16] == b"VP8X":
        # Extended format: canvas width/height minus one, 24-bit LE
        # at offsets 24 and 27 (same layout as the existing 99 cards).
        w = 1 + int.from_bytes(data[24:27], "little")
        h = 1 + int.from_bytes(data[27:30], "little")
        return (w, h)
    if data[12:16] == b"VP8 ":
        w, h = struct.unpack_from("<HH", data, 26)
        return (w & 0x3FFF, h & 0x3FFF)
    if data[12:16] == b"VP8L":
        b = data[21:25]
        w = 1 + ((b[0] | ((b[1] & 0x3F) << 8)))
        h = 1 + (((b[1] >> 6) | (b[2] << 2) | ((b[3] & 0xF) << 10)))
        return (w, h)
    return None


class TestWeaponStats(unittest.TestCase):
    def setUp(self):
        self.data = _load("weapon-stats.json")
        self.feed = _load("weapons-feed.json")

    def test_validates(self):
        errors = VALIDATE.validate(self.data, _schema("weapon-stats.schema.json"))
        self.assertEqual(errors, [])

    def test_counts(self):
        weapons = self.data["weapons"]
        self.assertEqual(len(weapons), 70)
        available = [w for w in weapons if w["stats_available"]]
        self.assertEqual(len(available), 69)
        self.assertEqual(self.data["status"], "verified")

    def test_matches_feed_slugs(self):
        feed_slugs = [w["slug"] for w in self.feed["weapons"]]
        stat_slugs = [w["slug"] for w in self.data["weapons"]]
        self.assertEqual(stat_slugs, feed_slugs)
        self.assertEqual(len(set(stat_slugs)), 70)

    def test_tenglong_unavailable(self):
        teng = [w for w in self.data["weapons"] if w["slug"] == "tenglong"]
        self.assertEqual(len(teng), 1)
        self.assertFalse(teng[0]["stats_available"])
        self.assertIsNone(teng[0]["thgl_item_id"])
        for field in ("weight_kg", "size", "reference_price", "fire_rate_rpm",
                      "capacity", "ammo", "damage", "armor_damage", "source"):
            self.assertIsNone(teng[0][field], field)
        self.assertEqual(teng[0]["firing_modes"], [])

    def test_excluded_weapons_absent(self):
        names = {w["name"] for w in self.data["weapons"]}
        self.assertFalse(names & EXCLUDED_NAMES)

    def test_stat_ranges(self):
        for w in self.data["weapons"]:
            if not w["stats_available"]:
                continue
            self.assertGreater(w["damage"], 0, w["slug"])
            self.assertGreater(w["armor_damage"], 0, w["slug"])
            self.assertGreater(w["fire_rate_rpm"], 0, w["slug"])
            self.assertGreater(w["capacity"], 0, w["slug"])
            self.assertGreater(w["weight_kg"], 0, w["slug"])
            self.assertGreater(w["reference_price"], 0, w["slug"])
            self.assertEqual(w["source"], "Auction House", w["slug"])
            self.assertTrue(w["firing_modes"], w["slug"])
            self.assertTrue(w["thgl_item_id"].startswith("item_"), w["slug"])


class TestAmmoChart(unittest.TestCase):
    def setUp(self):
        self.data = _load("ammo-chart.json")

    def test_validates(self):
        errors = VALIDATE.validate(self.data, _schema("ammo-chart.schema.json"))
        self.assertEqual(errors, [])

    def test_counts(self):
        rounds = self.data["rounds"]
        self.assertEqual(len(rounds), 124)
        self.assertEqual(self.data["status"], "verified")
        calibers = []
        for r in rounds:
            if r["caliber"] not in calibers:
                calibers.append(r["caliber"])
        self.assertEqual(len(calibers), 21)

    def test_per_level_consistency(self):
        for r in self.data["rounds"]:
            self.assertTrue(0 <= r["penetration_level"] <= 7, r["name"])
            self.assertGreater(r["damage_mult"], 0, r["name"])
            self.assertGreater(r["armor_damage_mult"], 0, r["name"])
            self.assertEqual([v["level"] for v in r["vs_armor"]], [1, 2, 3, 4, 5, 6])
            for v in r["vs_armor"]:
                if v["outcome"] == "full":
                    self.assertEqual(v["damage_pct"], 100, r["name"])
                elif v["outcome"] == "partial":
                    self.assertEqual(v["damage_pct"], 80, r["name"])
                else:
                    self.assertEqual(v["outcome"], "none", r["name"])
                    self.assertIsNone(v["damage_pct"], r["name"])
                self.assertGreater(v["armor_damage_mult"], 0, r["name"])


class TestEmergencyCard(unittest.TestCase):
    def setUp(self):
        self.data = _load("keycards.json")

    def test_validates(self):
        errors = VALIDATE.validate(self.data, _schema("keycards.schema.json"))
        self.assertEqual(errors, [])

    def test_count_is_100(self):
        self.assertEqual(len(self.data["cards"]), 100)

    def test_emergency_card(self):
        cards = [c for c in self.data["cards"] if c["slug"] == "emergency-access"]
        self.assertEqual(len(cards), 1)
        card = cards[0]
        self.assertEqual(card["name"]["en"], "Emergency Access Card")
        self.assertEqual(card["rarity"], "gold")
        self.assertIsNone(card["map"])
        self.assertIsNone(card["uses"])
        self.assertEqual(card["guide_price"], 8888)
        self.assertEqual(card["image"], "assets/img/keycards/kc-emergency-access.webp")

    def test_emergency_image_is_local_webp(self):
        path = ROOT / "web" / "assets" / "img" / "keycards" / "kc-emergency-access.webp"
        self.assertTrue(path.exists())
        self.assertEqual(_webp_size(path), (96, 96))

    def test_per_map_counts_unchanged(self):
        counts = {}
        for c in self.data["cards"]:
            if c["map"] is not None:
                counts[c["map"]] = counts.get(c["map"], 0) + 1
        self.assertEqual(counts, {
            "zero-dam": 19, "layali-grove": 22, "space-city": 15,
            "tide-prison": 15, "brakkesh": 19, "az3": 9,
        })


class TestI18nAndJs(unittest.TestCase):
    def test_i18n_keys_match(self):
        path = ROOT.parent.parent / "thgl-additions" / "i18n-weapons.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(set(data["en"]), set(data["fa"]))
        self.assertTrue(len(data["en"]) >= 25)
        for key in ("weapons.stats_damage", "ammo.title",
                    "ammo.outcome_full", "ops.emergency_title"):
            self.assertIn(key, data["en"], key)

    def test_js_passes_node_check(self):
        for name in ("weapons.js", "ammo-chart.js"):
            path = ROOT / "web" / "assets" / "js" / name
            proc = subprocess.run(["node", "--check", str(path)],
                                  capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, f"{name}: {proc.stderr}")
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("innerHTML", text, name)
            self.assertNotIn("https://", text, name)
            self.assertNotIn("http://", text.replace(
                "http://www.w3.org/2000/svg", ""), name)


if __name__ == "__main__":
    unittest.main()
