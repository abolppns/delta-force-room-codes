#!/usr/bin/env python3
"""Delta Force Tracker — fixes2 item 1: operator abilities (schema v2).

Run from the staging root:

  python3 -m unittest tests.test_fixes2_abilities -v

Static checks only (no browser, no full suite — the coordinator runs
those centrally). Covers:

  - data/operators.json: still 18 operators, schema_version 2, every
    operator carries an "abilities" array (empty allowed), every ability
    has name {en, fa} + kind, cooldown/duration/charges are null or
    numbers — never invented. The exact null counts are pinned:
    39/40 cooldowns null, 39/40 durations null, 40/40 charges null.
    The only 2 published numbers are pinned: Stinger Smokescreen
    cooldown 45s and Nox Silent Assault base duration 25s.
  - per-operator ability counts pinned (7 operators have none: their
    Fandom pages are empty stubs or do not exist at all).
  - D-Wolf cross-check against Spider's in-game screenshots: exactly
    the 4 screenshot abilities, kinds tactical/gadget/gadget/trait.
  - schema validation via tests/validate.py
  - fixes2/i18n-abilities.json: en/fa key sets identical, all values
    non-empty strings, every key under operators.
  - web/assets/js/operators.js renders the abilities section
    (no innerHTML, node --check, new key literals present).
"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
FRAGMENT = ROOT.parent.parent / "fixes2" / "i18n-abilities.json"

# Per-operator ability counts, pinned. The 7 empty operators have no
# ability content on the Fandom wiki at all (empty stub page: Martelo,
# Toxik; no page at all: Rover, Vlinder, Gizmo, N-Two, Morse) — empty
# means "nothing published in the checked sources", not "no abilities
# in the game".
ABILITY_COUNTS = {
    "d-wolf": 4, "martelo": 0, "nox": 4, "tempest": 3, "vyron": 4,
    "rover": 0, "stinger": 4, "toxik": 0, "vlinder": 0, "gizmo": 0,
    "n-two": 0, "shepherd": 4, "sineva": 4, "uluru": 4, "hackclaw": 4,
    "luna": 4, "morse": 0, "raptor": 1,
}

# Kind split pinned: 10 tactical, 20 gadget, 7 trait, 3 passive, 0 ultimate.
KIND_COUNTS = {"tactical": 10, "gadget": 20, "trait": 7, "passive": 3,
               "ultimate": 0}

# D-Wolf, from Spider's in-game screenshots (shared 2026-12-10):
# name -> kind. Cross-checked against Fandom — all four names match.
DWOLF_SCREENSHOT = {
    "Motorized Exoskeleton": "tactical",
    "Triple Blaster": "gadget",
    "Tactical Smoke Grenade": "gadget",
    "Tactical Slide": "trait",
}

# The only numbers published anywhere in the checked sources.
PUBLISHED_NUMBERS = {
    ("stinger", "Smokescreen", "cooldown_s"): 45,
    ("nox", "Silent Assault", "duration_s"): 25,
}


def _load_feed():
    return json.loads((ROOT / "data" / "operators.json").read_text())


class TestAbilitiesFeed(unittest.TestCase):
    def test_feed_shape(self):
        feed = _load_feed()
        self.assertEqual(feed["schema_version"], 2)
        self.assertEqual(feed["status"], "verified")
        self.assertEqual(len(feed["operators"]), 18)
        counts = {}
        for op in feed["operators"]:
            self.assertIn("abilities", op, op["slug"])
            self.assertIsInstance(op["abilities"], list, op["slug"])
            counts[op["slug"]] = len(op["abilities"])
        self.assertEqual(counts, ABILITY_COUNTS)
        total = sum(counts.values())
        self.assertEqual(total, 40)

    def test_every_ability_shape(self):
        feed = _load_feed()
        kinds = {}
        null_cd = null_du = null_ch = 0
        seen_numbers = {}
        for op in feed["operators"]:
            for ab in op["abilities"]:
                # Name is an English proper noun, identical in both languages.
                self.assertTrue(ab["name"]["en"], op["slug"])
                self.assertEqual(ab["name"]["en"], ab["name"]["fa"],
                                 f"{op['slug']}: name differs by language")
                self.assertIn(ab["kind"],
                              ("tactical", "gadget", "ultimate", "trait",
                               "passive"))
                kinds[ab["kind"]] = kinds.get(ab["kind"], 0) + 1
                # Description is published for every ability in v2.
                self.assertTrue(ab["description"]["en"], op["slug"])
                self.assertTrue(ab["description"]["fa"], op["slug"])
                for field in ("cooldown_s", "duration_s"):
                    value = ab[field]
                    self.assertTrue(
                        value is None or
                        (isinstance(value, (int, float)) and
                         not isinstance(value, bool) and value >= 0),
                        f"{op['slug']}/{ab['name']['en']}: bad {field} {value!r}")
                    if value is None:
                        if field == "cooldown_s":
                            null_cd += 1
                        else:
                            null_du += 1
                    else:
                        seen_numbers[(op["slug"], ab["name"]["en"],
                                      field)] = value
                charges = ab["charges"]
                self.assertTrue(
                    charges is None or
                    (isinstance(charges, int) and
                     not isinstance(charges, bool) and charges >= 1),
                    f"{op['slug']}/{ab['name']['en']}: bad charges {charges!r}")
                if charges is None:
                    null_ch += 1
        self.assertEqual(
            kinds, {k: v for k, v in KIND_COUNTS.items() if v})
        self.assertNotIn("ultimate", kinds)  # in the enum, unused in v2 data
        # Never invented: exactly the two published numbers, everything else null.
        self.assertEqual(seen_numbers, PUBLISHED_NUMBERS)
        self.assertEqual(null_cd, 39)
        self.assertEqual(null_du, 39)
        self.assertEqual(null_ch, 40)

    def test_dwolf_screenshot_cross_check(self):
        feed = _load_feed()
        dwolf = next(o for o in feed["operators"] if o["slug"] == "d-wolf")
        got = {ab["name"]["en"]: ab["kind"] for ab in dwolf["abilities"]}
        self.assertEqual(got, DWOLF_SCREENSHOT)

    def test_empty_operators_are_the_unpublished_ones(self):
        feed = _load_feed()
        empty = {o["slug"] for o in feed["operators"] if not o["abilities"]}
        self.assertEqual(empty, {"martelo", "rover", "toxik", "vlinder",
                                 "gizmo", "n-two", "morse"})

    def test_sources_cover_abilities(self):
        feed = _load_feed()
        ids = {s["id"] for s in feed["sources"]}
        for wanted in ("th-gl-abilities-check", "fandom-operator-pages",
                       "fandom-tactical-gear", "fandom-gadgets",
                       "fandom-traits", "spider-screenshots-dwolf"):
            self.assertIn(wanted, ids, f"missing source {wanted}")
        self.assertIn("40 abilities", feed["data_note"])
        self.assertIn("اعلام نشده", feed["data_note"])

    def test_validate_operators(self):
        proc = subprocess.run(
            [sys.executable, "tests/validate.py",
             "schemas/operators.schema.json", "data/operators.json"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("OK", proc.stdout)


class TestAbilitiesI18nFragment(unittest.TestCase):
    def test_fragment_shape(self):
        keys = json.loads(FRAGMENT.read_text(encoding="utf-8"))
        self.assertEqual(set(keys), {"en", "fa"})
        self.assertEqual(set(keys["en"]), set(keys["fa"]),
                         "en/fa key sets must be identical")
        for lang in ("en", "fa"):
            for key, value in keys[lang].items():
                self.assertTrue(key.startswith("operators."),
                                f"key outside operators.*: {key}")
                self.assertIsInstance(value, str, key)
                self.assertTrue(value.strip(), f"empty value: {key}")
        for key in ("operators.abilities_title", "operators.abilities_empty",
                    "operators.cooldown_label", "operators.duration_label",
                    "operators.not_announced", "operators.unit_s",
                    "operators.kind_tactical", "operators.kind_gadget",
                    "operators.kind_trait", "operators.kind_passive",
                    "operators.kind_ultimate"):
            self.assertIn(key, keys["en"], f"missing key: {key}")


class TestAbilitiesJs(unittest.TestCase):
    def test_js_rules(self):
        js = (WEB / "assets" / "js" / "operators.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("https://", js)
        self.assertNotIn("document.write", js)
        self.assertNotIn("eval(", js)
        for key in ("operators.abilities_title", "operators.abilities_empty",
                    "operators.cooldown_label", "operators.duration_label",
                    "operators.not_announced", "operators.unit_s",
                    "operators.kind_tactical", "operators.kind_gadget",
                    "operators.kind_trait", "operators.kind_passive",
                    "operators.kind_ultimate"):
            self.assertIn('"%s"' % key, js, f"JS never references {key}")
        self.assertIn("abilitiesSection", js)
        self.assertIn("op.abilities", js)
        proc = subprocess.run(["node", "--check",
                               str(WEB / "assets" / "js" / "operators.js")],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)


if __name__ == "__main__":
    unittest.main()
